import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireApproved, isDenied } from '@/lib/api-guard';
import { logSearch } from '@/server/models/search-log.model';
import { rateLimit } from '@/lib/rate-limit';
import { parseSearchQuery } from '@/lib/search-params';
import { runSearch, classifySearchError } from '@/server/services/search.service';

/**
 * GET /api/search?q=query&cuisine=italian&difficulty=easy&limit=10
 *
 * The app itself no longer calls this — the home page renders search on the
 * server. It is kept so ranking can be inspected over HTTP (`curl`) alongside
 * `npm run eval-search`, and because it shares `runSearch()` with the page, what
 * it reports cannot drift from what the UI shows.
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

    const { query, cuisine, difficulty, limit } = parseSearchQuery(request.nextUrl.searchParams);

    if (!query) {
      return NextResponse.json(
        { success: false, error: 'Search query is required' },
        { status: 400 }
      );
    }

    const { results, strong, weak, reranked, responseTime } = await runSearch({
      query,
      cuisine,
      difficulty,
      limit,
    });

    // An HTTP search is a genuine search intent, so it is logged. Page renders
    // are not — see the note in search.service.ts.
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
    console.error('Hybrid search error:', {
      message,
      codeName: error?.codeName,
      code: error?.code,
      error,
    });

    const unavailable = classifySearchError(error);
    if (unavailable) {
      return NextResponse.json(
        { success: false, error: unavailable.message },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { success: false, error: 'Search failed. Please try again.' },
      { status: 500 }
    );
  }
}
