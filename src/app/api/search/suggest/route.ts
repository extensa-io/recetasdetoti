import { NextRequest, NextResponse } from 'next/server';
import { requireApproved, isDenied } from '@/lib/api-guard';
import { rateLimit } from '@/lib/rate-limit';
import { suggestRecipes } from '@/server/models/recipe.model';

/**
 * GET /api/search/suggest?q=parg&limit=8
 *
 * Title prefix suggestions for the as-you-type dropdown.
 *
 * Kept separate from /api/search on purpose. This fires on keystrokes, so it must
 * stay cheap: one Atlas Search autocomplete query, no embedding call, no
 * reranker. It is also NOT written to searchlogs — logging every prefix would
 * bury real queries under partial ones like "p", "pa", "par".
 *
 * Returns an empty list rather than an error for short or unmatched input, so a
 * dropdown never has to render a failure state mid-typing.
 */
export async function GET(request: NextRequest) {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;

    // Generous relative to /api/search's 30/min because typing is bursty, but
    // present so a stuck client cannot hammer Atlas.
    if (!rateLimit(`suggest:${gate.user.id}`, 120, 60 * 1000).allowed) {
      return NextResponse.json({ success: true, data: { suggestions: [] } });
    }

    const query = request.nextUrl.searchParams.get('q') ?? '';
    const limit = Math.min(parseInt(request.nextUrl.searchParams.get('limit') || '8', 10) || 8, 20);

    const suggestions = await suggestRecipes(query, limit);

    return NextResponse.json({ success: true, data: { suggestions } });
  } catch (error: any) {
    // A missing or still-building autocomplete mapping must not surface as a
    // broken search box; degrade to no suggestions.
    console.error('Suggest error:', error?.message ?? error);
    return NextResponse.json({ success: true, data: { suggestions: [] } });
  }
}
