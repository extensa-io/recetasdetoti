import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';

export interface RecipeEmbedding {
  vector: number[];
  model: string;
  createdAt: Date;
}

export interface VocabEntry {
  word: string;
  translation: string;
}

export interface BilingualIngredient {
  original: string;
  english: string;
}

export interface BilingualStep {
  original: string;
  english: string;
  vocab: VocabEntry[];
}

export interface BilingualData {
  ingredients: BilingualIngredient[];
  steps: BilingualStep[];
  vocabLegend: VocabEntry[];
}

export type RecipeLanguage = 'en' | 'es' | 'it' | 'fr' | 'pt';

export interface IRecipe {
  _id?: ObjectId;
  title: string;
  slug: string;
  content: string;
  language?: RecipeLanguage;
  originalContent?: string;
  bilingualData?: BilingualData;
  difficulty?: 'easy' | 'medium' | 'hard';
  cuisine?: string;
  category?: string[];
  servings?: string | null;
  prepTime?: string | null;
  cookTime?: string | null;
  imageUrl?: string;
  rating?: number;
  reviewCount?: number;
  embedding?: RecipeEmbedding;
  searchText?: string;
  source?: string;
  createdBy?: ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

export async function getRecipeCollection() {
  const db = await getDb();
  return db.collection<IRecipe>('recipes');
}

/** A recipe as rendered in the browse list: no content, no embedding vector. */
export interface RecipeListItem {
  _id: string;
  slug: string;
  title: string;
  difficulty?: string;
  cuisine?: string;
  language?: string;
}

/**
 * The full browse list, title-sorted. Shared by the home page (server-rendered)
 * and GET /api/recipes so the two cannot drift apart. `_id` is returned as a
 * string so the result can cross the server/client boundary directly.
 */
export async function listRecipes(): Promise<RecipeListItem[]> {
  const recipesCollection = await getRecipeCollection();
  const recipes = await recipesCollection
    .find({})
    .project<{
      _id: ObjectId;
      slug: string;
      title: string;
      difficulty?: string;
      cuisine?: string;
      language?: string;
    }>({ title: 1, slug: 1, _id: 1, difficulty: 1, cuisine: 1, language: 1 })
    .sort({ title: 1 })
    .toArray();

  return recipes.map((recipe) => ({
    _id: recipe._id.toString(),
    slug: recipe.slug,
    title: recipe.title,
    difficulty: recipe.difficulty,
    cuisine: recipe.cuisine,
    language: recipe.language,
  }));
}

export interface RecipeSuggestion {
  _id: string;
  slug: string;
  title: string;
  cuisine?: string;
}

/**
 * Title prefix suggestions for as-you-type search.
 *
 * Deliberately cheap: a single `$search` autocomplete query against the
 * edgeGram mapping on `title`. No query embedding, no `$rankFusion` and no
 * `$rerank` — this fires on every keystroke, so it must not call Voyage or a
 * cross-encoder. Full hybrid search still runs when the user submits.
 *
 * Matches titles only. Suggestions should be dish names the user can recognise
 * and pick, not fragments of instructions.
 */
export async function suggestRecipes(
  prefix: string,
  limit = 8
): Promise<RecipeSuggestion[]> {
  const query = prefix.trim();
  if (query.length < 2) return [];

  const collection = await getRecipeCollection();

  const docs = await collection
    .aggregate([
      {
        $search: {
          index: 'recipe_search_index',
          // Two clauses, not one fuzzy clause. A single fuzzy autocomplete ranks
          // by relevance that treats a one-edit match as good as an exact
          // prefix, which put "Chicken Parm" above "Pargo Rojo" for "parg" and
          // "Crab Cakes" above "Spaghetti Carbonara" for "carb". Boosting the
          // exact-prefix clause keeps typo tolerance as a fallback rather than a
          // competitor.
          compound: {
            should: [
              {
                autocomplete: {
                  query,
                  path: 'title',
                  tokenOrder: 'sequential',
                  score: { boost: { value: 5 } },
                },
              },
              {
                autocomplete: {
                  query,
                  path: 'title',
                  tokenOrder: 'sequential',
                  // prefixLength keeps the first character exact, so suggestions
                  // stay predictable while typing.
                  fuzzy: { maxEdits: 1, prefixLength: 1 },
                },
              },
            ],
            minimumShouldMatch: 1,
          },
        },
      },
      { $limit: limit },
      { $project: { _id: 1, slug: 1, title: 1, cuisine: 1 } },
    ])
    .toArray();

  return docs.map((doc) => ({
    _id: doc._id.toString(),
    slug: doc.slug,
    title: doc.title,
    cuisine: doc.cuisine,
  }));
}

/** Voyage cross-encoder used by the `$rerank` stage. Multilingual. */
const RERANK_MODEL = 'rerank-2.5';

/**
 * Rerank score at or above which a result is presented as a confident match.
 *
 * Measured against this corpus: irrelevant results cluster at 0.42–0.48 while
 * genuine matches score 0.59+ (usually 0.7+). A query with no real answer in the
 * collection tops out around 0.44, so nothing clears the bar — which is the
 * correct outcome rather than a failure.
 *
 * Results below this are returned but flagged `strong: false` so the UI can
 * demote them instead of presenting noise as an authoritative hit.
 */
export const STRONG_MATCH_THRESHOLD = 0.55;

export interface HybridSearchResult {
  _id: ObjectId;
  title: string;
  slug: string;
  difficulty?: string;
  cuisine?: string;
  rating?: number;
  reviewCount?: number;
  /** Rerank relevance score when reranked; fusion score otherwise. */
  score?: number;
  /** True when `score` cleared STRONG_MATCH_THRESHOLD. Always true unreranked. */
  strong: boolean;
}

export interface HybridSearchResponse {
  results: HybridSearchResult[];
  /**
   * Whether `$rerank` ran. False means scores are raw fusion scores, which are
   * not comparable to STRONG_MATCH_THRESHOLD, so nothing gets demoted.
   */
  reranked: boolean;
}

/**
 * Hybrid Search — combines vector and full-text search via `$rankFusion`, then
 * reorders the fused candidates with a Voyage cross-encoder via `$rerank`.
 *
 * The reranker is what makes results trustworthy. `$rankFusion` scores purely by
 * rank, so its vector sub-pipeline contributes its full candidate list no matter
 * how weak the matches are; on a small collection that means a large fraction of
 * the database is injected into every result set. Reciprocal rank fusion has no
 * notion of "none of these are any good", so a cross-encoder has to supply it.
 *
 * `$rerank` is an Atlas-only Preview feature (MongoDB 8.3+) and requires the
 * $rerank Project Setting to be enabled. When it is unavailable — local dev,
 * Atlas Local via `npm run docker`, a disabled toggle, or a Preview API change —
 * this falls back to unreranked fusion rather than failing the search. The
 * fallback is triggered by the error itself, not by configuration, so a Preview
 * change degrades relevance instead of taking search down.
 *
 * Requires: recipe_vector_index and recipe_search_index on MongoDB Atlas 8.0+
 */
export async function searchRecipesHybrid(
  query: string,
  queryVector: number[],
  options: {
    limit?: number;
    cuisine?: string;
    difficulty?: string;
    /** Set false to skip `$rerank` (used by the eval harness for baselines). */
    rerank?: boolean;
  } = {}
): Promise<HybridSearchResponse> {
  const collection = await getRecipeCollection();
  const { limit = 10, cuisine, difficulty, rerank = true } = options;

  // Over-fetch so fusion has enough candidates. A cross-encoder makes a larger
  // pool helpful rather than harmful — it can only reorder what it is given —
  // so this is deliberately wider than the unreranked pipeline needed.
  const innerLimit = Math.max(limit * 6, 60);
  // ANN candidate pool, capped so large `limit` values don't blow up the scan.
  const numCandidates = Math.min(innerLimit * 10, 1000);

  const wildcardTerms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 1)
    .map((t) => `${t}*`);

  const textFilters = [
    ...(cuisine ? [{ equals: { path: 'cuisine', value: cuisine } }] : []),
    ...(difficulty ? [{ equals: { path: 'difficulty', value: difficulty } }] : []),
  ];

  const vectorFilter =
    cuisine || difficulty
      ? {
          filter: {
            $and: [
              ...(cuisine ? [{ cuisine: { $eq: cuisine } }] : []),
              ...(difficulty ? [{ difficulty: { $eq: difficulty } }] : []),
            ],
          },
        }
      : {};

  const fusionStages: any[] = [
    {
      $rankFusion: {
        input: {
          pipelines: {
            vector: [
              {
                $vectorSearch: {
                  index: 'recipe_vector_index',
                  path: 'embedding.vector',
                  queryVector,
                  numCandidates,
                  limit: innerLimit,
                  ...vectorFilter,
                },
              },
            ],
            text: [
              {
                $search: {
                  index: 'recipe_search_index',
                  compound: {
                    should: [
                      {
                        text: {
                          query,
                          path: ['title', 'content', 'searchText'],
                          fuzzy: { maxEdits: 1 },
                        },
                      },
                      {
                        wildcard: {
                          query: wildcardTerms,
                          path: 'searchText',
                          allowAnalyzedField: true,
                        },
                      },
                    ],
                    minimumShouldMatch: 1,
                    ...(textFilters.length > 0 ? { filter: textFilters } : {}),
                  },
                },
              },
              { $limit: innerLimit },
            ],
          },
        },
        combination: {
          weights: { vector: 0.5, text: 0.5 },
        },
      },
    },
  ];

  const projection = {
    $project: {
      title: 1,
      slug: 1,
      difficulty: 1,
      cuisine: 1,
      rating: 1,
      reviewCount: 1,
      score: 1,
      'embedding.model': 1,
      'embedding.createdAt': 1,
    },
  };

  // `$rerank` errors outright if a `path` field is missing from any input
  // document, so guarantee searchText exists. Recipes created before
  // buildSearchText was introduced may not have it.
  const rerankStages = [
    { $set: { searchText: { $ifNull: ['$searchText', ''] } } },
    {
      $rerank: {
        model: RERANK_MODEL,
        query: { text: query },
        path: ['title', 'searchText'],
        numDocsToRerank: innerLimit,
      },
    },
    // $rerank replaces $meta score with its own relevance score.
    { $addFields: { score: { $meta: 'score' } } },
    { $limit: limit },
    projection,
  ];

  // Note: the fused score is NOT read via { $meta: 'searchScore' } — that is only
  // valid directly after $search and silently yields nothing after $rankFusion,
  // which is how the previous ranking regression went unnoticed.
  const unrankedStages = [
    { $addFields: { score: { $meta: 'score' } } },
    { $limit: limit },
    projection,
  ];

  if (rerank) {
    try {
      const docs = (await collection
        .aggregate([...fusionStages, ...rerankStages])
        .toArray()) as HybridSearchResult[];

      return {
        results: docs.map((doc) => ({
          ...doc,
          strong: (doc.score ?? 0) >= STRONG_MATCH_THRESHOLD,
        })),
        reranked: true,
      };
    } catch (error) {
      // Preview feature: degrade to unreranked fusion rather than failing search.
      console.warn(
        '$rerank unavailable, falling back to unreranked hybrid search:',
        error instanceof Error ? error.message : error
      );
    }
  }

  const docs = (await collection
    .aggregate([...fusionStages, ...unrankedStages])
    .toArray()) as HybridSearchResult[];

  // Fusion scores are rank-derived and not comparable to the rerank threshold,
  // so nothing is demoted on this path.
  return {
    results: docs.map((doc) => ({ ...doc, strong: true })),
    reranked: false,
  };
}