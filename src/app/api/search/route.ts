import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireApproved, isDenied } from '@/lib/api-guard';
import { logSearch } from '@/server/models/search-log.model';
import { rateLimit } from '@/lib/rate-limit';
import { searchRecipesHybrid } from '@/server/models/recipe.model';
import { EmbeddingService } from '@/server/services/embedding.service';

// Small in-memory TTL cache for query embeddings. Repeat searches (common when
// users retype the same terms) reuse the vector instead of re-calling Voyage.
const QUERY_CACHE_TTL_MS = 5 * 60 * 1000;
const QUERY_CACHE_MAX = 500;
const queryEmbeddingCache = new Map<string, { vector: number[]; expiresAt: number }>();

async function getQueryEmbedding(query: string): Promise<number[]> {
  const key = query.trim().toLowerCase();
  const now = Date.now();
  const cached = queryEmbeddingCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.vector;
  }

  const { embedding } = await new EmbeddingService().generateQueryEmbedding(query);

  if (queryEmbeddingCache.size >= QUERY_CACHE_MAX) {
    for (const [k, v] of queryEmbeddingCache) {
      if (v.expiresAt <= now) queryEmbeddingCache.delete(k);
    }
    if (queryEmbeddingCache.size >= QUERY_CACHE_MAX) {
      queryEmbeddingCache.delete(queryEmbeddingCache.keys().next().value!);
    }
  }
  queryEmbeddingCache.set(key, { vector: embedding, expiresAt: now + QUERY_CACHE_TTL_MS });
  return embedding;
}

/**
 * GET /api/search?q=query&cuisine=italian&difficulty=easy&limit=10
 *
 * Hybrid search combining vector search and full-text search via $scoreFusion.
 * Requires: recipe_vector_index and recipe_search_index on MongoDB Atlas 8.0+
 * Requires: VOYAGE_API_KEY environment variable
 */
export async function GET(request: NextRequest) {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;

    // Rate limit: 30 searches per minute per user (each embeds via Voyage).
    if (!rateLimit(`search:${gate.user.id}`, 30, 60 * 1000).allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many searches. Please slow down.' },
        { status: 429 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    const query = searchParams.get('q') || '';
    const cuisine = searchParams.get('cuisine') || undefined;
    const difficulty = searchParams.get('difficulty') || undefined;
    const limit = Math.min(parseInt(searchParams.get('limit') || '10', 10), 100);

    if (!query.trim()) {
      return NextResponse.json({ success: false, error: 'Search query is required' }, { status: 400 });
    }

    if (!process.env.VOYAGE_API_KEY) {
      return NextResponse.json(
        { success: false, error: 'Search is not configured. VOYAGE_API_KEY is missing.' },
        { status: 503 }
      );
    }

    const startedAt = Date.now();
    const queryVector = await getQueryEmbedding(query);

    const { results, reranked } = await searchRecipesHybrid(query, queryVector, {
      cuisine,
      difficulty,
      limit,
    });
    const responseTime = Date.now() - startedAt;

    // Split on relevance so the UI can present weak matches as "possibly
    // related" instead of showing noise as an authoritative result. When the
    // reranker did not run, scores are not comparable to the threshold and
    // everything stays in `results`.
    const strong = results.filter((r) => r.strong);
    const weak = results.filter((r) => !r.strong);

    // Log the search and what it showed. `searchId` goes back to the client so a
    // click can be attributed to this exact ranking. logSearch never throws.
    // Guard the id: an unparseable session id must degrade logging, not break
    // search by throwing out of the handler.
    const userId = ObjectId.isValid(gate.user.id) ? new ObjectId(gate.user.id) : undefined;

    const searchId = await logSearch({
      ...(userId ? { userId } : {}),
      query,
      searchType: 'hybrid',
      resultsCount: results.length,
      reranked,
      strongCount: strong.length,
      responseTime,
      ...(cuisine || difficulty ? { filters: { cuisine, difficulty } } : {}),
      results: results.map((r, index) => ({
        recipeId: r._id,
        slug: r.slug,
        position: index + 1,
        score: r.score,
        strong: r.strong,
      })),
    });

    return NextResponse.json({
      success: true,
      data: {
        results: strong,
        weakResults: weak,
        reranked,
        query,
        searchId: searchId?.toString() ?? null,
        filters: { cuisine, difficulty },
        pagination: { limit, count: results.length },
      },
    });
  } catch (error: any) {
    const message: string = error?.message ?? String(error);
    console.error('Hybrid search error:', { message, codeName: error?.codeName, code: error?.code, error });

    const isAtlasUnsupported =
      error?.codeName === 'CommandNotSupported' ||
      message.includes('not supported') ||
      message.includes('$scoreFusion') ||
      message.includes('$rankFusion') ||
      message.includes("Unrecognized pipeline stage name") ||
      message.includes('unknown top level operator');

    if (isAtlasUnsupported) {
      return NextResponse.json(
        { success: false, error: 'Hybrid search is not available on this cluster. MongoDB Atlas 8.0+ required.' },
        { status: 503 }
      );
    }

    const isIndexMissing =
      error?.codeName === 'IndexNotFound' ||
      message.includes('index');

    if (isIndexMissing) {
      return NextResponse.json(
        { success: false, error: 'Search index not found. Run scripts/create-atlas-indexes.ts to create it.' },
        { status: 503 }
      );
    }

    return NextResponse.json({ success: false, error: 'Search failed. Please try again.' }, { status: 500 });
  }
}
