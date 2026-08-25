import { ObjectId } from 'mongodb';
import {
  searchRecipesHybrid,
  getRecipeCollection,
  type HybridSearchResult,
} from '@/server/models/recipe.model';
import { getSearchLogCollection } from '@/server/models/search-log.model';
import { EmbeddingService } from '@/server/services/embedding.service';

/**
 * The one place a hybrid search is executed.
 *
 * Both the page render and `GET /api/search` go through here so the ranking a
 * user sees and the ranking you can inspect over HTTP cannot drift apart —
 * which is how an earlier scoring regression went unnoticed (see CLAUDE.md).
 *
 * Note what is *not* here: logging. A search is an event that happens once; its
 * results are a projection that can be rendered any number of times (a reload, a
 * back-navigation, a shared link). Conflating the two is what made every render
 * write a `searchlogs` document. Logging belongs to the caller that represents a
 * genuine search intent.
 */

// ── caches ────────────────────────────────────────────────────────────────────
//
// Both are module-level, so on Vercel they are per-instance and best-effort: a
// miss costs a re-run, never a wrong answer.

/** Query embeddings. Repeat searches reuse the vector instead of calling Voyage. */
const QUERY_CACHE_TTL_MS = 5 * 60 * 1000;
const QUERY_CACHE_MAX = 500;
const queryEmbeddingCache = new Map<string, { vector: number[]; expiresAt: number }>();

/**
 * Whole result sets, so the search a Server Action just ran is not run again by
 * the page render it redirects to. Short-lived: this exists to bridge one
 * redirect, not to serve stale rankings.
 */
const RESULT_CACHE_TTL_MS = 60 * 1000;
const RESULT_CACHE_MAX = 200;
const resultCache = new Map<string, { value: SearchResults; expiresAt: number }>();

/** Test seam: module-level caches otherwise leak state between test cases. */
export function __resetSearchCaches(): void {
  queryEmbeddingCache.clear();
  resultCache.clear();
}

function evict<T>(cache: Map<string, { expiresAt: number } & T>, max: number, now: number) {
  if (cache.size < max) return;
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(key);
  }
  if (cache.size >= max) {
    cache.delete(cache.keys().next().value!);
  }
}

async function getQueryEmbedding(query: string): Promise<number[]> {
  const key = query.trim().toLowerCase();
  const now = Date.now();
  const cached = queryEmbeddingCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.vector;
  }

  const { embedding } = await new EmbeddingService().generateQueryEmbedding(query);

  evict(queryEmbeddingCache, QUERY_CACHE_MAX, now);
  queryEmbeddingCache.set(key, { vector: embedding, expiresAt: now + QUERY_CACHE_TTL_MS });
  return embedding;
}

// ── errors ────────────────────────────────────────────────────────────────────

export type SearchUnavailableCode = 'not-configured' | 'atlas-unsupported' | 'index-missing';

/**
 * Search cannot run for an environmental reason, as opposed to failing. Carries
 * a code so the route can map it to a 503 and the page can render it, from one
 * classification rather than two.
 */
export class SearchUnavailableError extends Error {
  constructor(
    readonly code: SearchUnavailableCode,
    message: string
  ) {
    super(message);
    this.name = 'SearchUnavailableError';
  }
}

const UNAVAILABLE_MESSAGES: Record<SearchUnavailableCode, string> = {
  'not-configured': 'Search is not configured. VOYAGE_API_KEY is missing.',
  'atlas-unsupported':
    'Hybrid search is not available on this cluster. MongoDB Atlas 8.0+ required.',
  'index-missing': 'Search index not found. Run scripts/create-atlas-indexes.ts to create it.',
};

export function unavailable(code: SearchUnavailableCode): SearchUnavailableError {
  return new SearchUnavailableError(code, UNAVAILABLE_MESSAGES[code]);
}

/**
 * Message for a code that arrived as an untrusted string (from a URL). Unknown
 * codes get the generic message rather than being echoed back to the page.
 */
export function unavailableMessage(code: string | undefined): string {
  return (
    UNAVAILABLE_MESSAGES[code as SearchUnavailableCode] ?? 'Search is currently unavailable.'
  );
}

/**
 * Classify a thrown search error. An already-typed `SearchUnavailableError`
 * passes through; anything else is matched against the Atlas signals that mean
 * "this cluster can't do this" rather than "this search failed".
 */
export function classifySearchError(error: any): SearchUnavailableError | null {
  if (error instanceof SearchUnavailableError) return error;

  const message: string = error?.message ?? String(error);

  const isAtlasUnsupported =
    error?.codeName === 'CommandNotSupported' ||
    message.includes('not supported') ||
    message.includes('$scoreFusion') ||
    message.includes('$rankFusion') ||
    message.includes('Unrecognized pipeline stage name') ||
    message.includes('unknown top level operator');

  if (isAtlasUnsupported) return unavailable('atlas-unsupported');

  // Match the "index isn't there" phrasings specifically. A bare
  // `message.includes('index')` also caught unrelated failures — anything
  // mentioning `recipe_search_index` in a stack, for instance — and reported
  // them to the user as a missing index.
  const isIndexMissing =
    error?.codeName === 'IndexNotFound' ||
    /index not found/i.test(message) ||
    /no such index/i.test(message) ||
    /unknown search index/i.test(message) ||
    /index .* (?:not found|does not exist)/i.test(message);
  if (isIndexMissing) return unavailable('index-missing');

  return null;
}

// ── running a search ──────────────────────────────────────────────────────────

export interface SearchOptions {
  query: string;
  cuisine?: string;
  difficulty?: string;
  limit?: number;
}

export interface SearchResults {
  /** Every result in rank order, strong then weak. */
  results: HybridSearchResult[];
  strong: HybridSearchResult[];
  weak: HybridSearchResult[];
  reranked: boolean;
  responseTime: number;
}

function cacheKey({ query, cuisine, difficulty, limit }: SearchOptions): string {
  return [query.trim().toLowerCase(), cuisine ?? '', difficulty ?? '', limit ?? ''].join('|');
}

/**
 * Run the hybrid pipeline and split the results on relevance. When the reranker
 * did not run, scores are not comparable to the threshold, so everything stays
 * strong (see `searchRecipesHybrid`).
 */
export async function runSearch(options: SearchOptions): Promise<SearchResults> {
  if (!process.env.VOYAGE_API_KEY) {
    throw unavailable('not-configured');
  }

  const key = cacheKey(options);
  const now = Date.now();
  const cached = resultCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const startedAt = Date.now();
  const queryVector = await getQueryEmbedding(options.query);
  const { results, reranked } = await searchRecipesHybrid(options.query, queryVector, {
    cuisine: options.cuisine,
    difficulty: options.difficulty,
    limit: options.limit,
  });

  const value: SearchResults = {
    results,
    strong: results.filter((r) => r.strong),
    weak: results.filter((r) => !r.strong),
    reranked,
    responseTime: Date.now() - startedAt,
  };

  evict(resultCache, RESULT_CACHE_MAX, now);
  resultCache.set(key, { value, expiresAt: now + RESULT_CACHE_TTL_MS });
  return value;
}

// ── rehydrating a past search ─────────────────────────────────────────────────

/** How old a logged search may be and still be replayed instead of re-run. */
export const REHYDRATE_MAX_AGE_MS = 30 * 60 * 1000;

export interface RehydratedSearch {
  strong: SerializedResult[];
  weak: SerializedResult[];
  reranked: boolean;
}

/**
 * Rebuild a result view from the search log rather than re-running the pipeline.
 *
 * `searchlogs` already stores the full ranking, so returning to a result view
 * costs one indexed `find` instead of an embedding call plus `$rankFusion` plus
 * `$rerank`. It is also deterministic where a re-run is not: it reproduces the
 * ranking that was actually shown and logged, and it survives deploys, scale-out
 * and region routing, none of which an in-process cache does.
 *
 * Bounded by age so a stale bookmark re-searches rather than replaying an old
 * answer, and scoped by `userId` so one user cannot read another's log.
 */
export async function rehydrateSearch(params: {
  searchId: string;
  userId?: ObjectId;
  maxAgeMs?: number;
}): Promise<RehydratedSearch | null> {
  const { searchId, userId, maxAgeMs = REHYDRATE_MAX_AGE_MS } = params;
  if (!ObjectId.isValid(searchId)) return null;

  try {
    const logs = await getSearchLogCollection();
    const log = await logs.findOne({
      _id: new ObjectId(searchId),
      ...(userId ? { userId } : {}),
    });

    if (!log?.results?.length) return null;

    const age = Date.now() - (log.createdAt?.getTime() ?? 0);
    if (age > maxAgeMs) return null;

    const ranking = [...log.results].sort((a, b) => a.position - b.position);

    const recipes = await getRecipeCollection()
      .then((collection) =>
        collection
          .find(
            { slug: { $in: ranking.map((r) => r.slug) } },
            { projection: { title: 1, slug: 1, cuisine: 1, difficulty: 1 } }
          )
          .toArray()
      );

    const bySlug = new Map(recipes.map((r) => [r.slug, r]));

    const ordered: Array<{ entry: (typeof ranking)[number]; recipe: (typeof recipes)[number] }> = [];
    for (const entry of ranking) {
      const recipe = bySlug.get(entry.slug);
      // A recipe deleted since the search simply drops out of the replay.
      if (recipe) ordered.push({ entry, recipe });
    }

    if (ordered.length === 0) return null;

    const toResult = ({ entry, recipe }: (typeof ordered)[number]): SerializedResult => ({
      _id: recipe._id.toString(),
      slug: recipe.slug,
      title: recipe.title,
      cuisine: recipe.cuisine,
      difficulty: recipe.difficulty,
      score: entry.score,
    });

    return {
      strong: ordered.filter((o) => o.entry.strong).map(toResult),
      weak: ordered.filter((o) => !o.entry.strong).map(toResult),
      reranked: log.reranked ?? false,
    };
  } catch (error) {
    // Replay is an optimisation. If it fails, the caller re-runs the search.
    console.error('Failed to rehydrate search:', error);
    return null;
  }
}

// ── client boundary ───────────────────────────────────────────────────────────

export interface SerializedResult {
  _id: string;
  slug: string;
  title: string;
  cuisine?: string;
  difficulty?: string;
  score?: number;
}

/**
 * Map results for a Client Component. Required, not cosmetic: `_id` is an
 * `ObjectId`, and passing one across the boundary throws "Only plain objects can
 * be passed to Client Components".
 */
export function serializeResults(results: HybridSearchResult[]): SerializedResult[] {
  return results.map((r) => ({
    _id: r._id.toString(),
    slug: r.slug,
    title: r.title,
    cuisine: r.cuisine,
    difficulty: r.difficulty,
    score: r.score,
  }));
}
