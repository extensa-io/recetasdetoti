import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireApproved, isDenied } from '@/lib/api-guard';
import { recordSearchClick } from '@/server/models/search-log.model';

/**
 * POST /api/search/click — attribute a result click to a logged search.
 *
 * Body: { searchId, recipeId, position }
 *
 * Which result a real person picked, for a real query, at a known position is the
 * only unbiased relevance signal available. It replaces hand-written labels in
 * the eval harness and shows which queries genuinely fail.
 *
 * Fire-and-forget by design: the client sends this with `keepalive` while
 * navigating away, so the response body is irrelevant and a failure must never
 * interfere with opening the recipe.
 */
export async function POST(request: NextRequest) {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;

    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
    }

    const { searchId, recipeId, position } = body;

    if (!ObjectId.isValid(searchId) || !ObjectId.isValid(recipeId)) {
      return NextResponse.json(
        { success: false, error: 'searchId and recipeId must be valid ids' },
        { status: 400 }
      );
    }

    const rank = Number(position);
    if (!Number.isInteger(rank) || rank < 1) {
      return NextResponse.json(
        { success: false, error: 'position must be a positive integer' },
        { status: 400 }
      );
    }

    // Scoped to the caller, so a user cannot append clicks to someone else's log.
    const recorded = await recordSearchClick(
      new ObjectId(searchId),
      { recipeId: new ObjectId(recipeId), position: rank },
      ObjectId.isValid(gate.user.id) ? new ObjectId(gate.user.id) : undefined
    );

    if (!recorded) {
      return NextResponse.json({ success: false, error: 'Search log not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Search click logging error:', error);
    return NextResponse.json({ success: false, error: 'Failed to record click' }, { status: 500 });
  }
}
