import { NextRequest, NextResponse } from 'next/server';
import { requireApproved, isDenied, readJsonBody } from '@/lib/api-guard';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { getCookingHistoryCollection } from '@/server/models/cooking-history.model';
import { Filter, ObjectId } from 'mongodb';
import type { IRecipe } from '@/server/models/recipe.model';

interface RouteContext {
  params: Promise<{
    slug: string;
  }>;
}

// GET /api/recipes/[slug]/cooking-history - Get cooking history for a recipe
export async function GET(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;
    const userId = new ObjectId(gate.user.id);

    // Await params before using (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find recipe (only need its _id)
    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne(
      { slug } as Filter<IRecipe>,
      { projection: { _id: 1 } }
    );

    if (!recipe) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // Get cooking history
    const cookingHistoryCollection = await getCookingHistoryCollection();
    const history = await cookingHistoryCollection
      .find({
        userId,
        recipeId: recipe._id,
      })
      .sort({ cookedAt: -1 })
      .toArray();

    // Get last cooked date
    const lastCooked = history.length > 0 ? history[0].cookedAt : null;

    return NextResponse.json({
      success: true,
      data: {
        lastCooked,
        totalCount: history.length,
        history: history.map(h => ({
          id: h._id?.toString(),
          cookedAt: h.cookedAt,
        })),
      },
    });
  } catch (error) {
    console.error('Cooking history fetch error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// POST /api/recipes/[slug]/cooking-history - Record "I cooked it today"
export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;
    const userId = new ObjectId(gate.user.id);

    // Await params before using (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find recipe (only need its _id)
    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne(
      { slug } as Filter<IRecipe>,
      { projection: { _id: 1 } }
    );

    if (!recipe) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // "Today" has to mean the cook's today, not the serverless region's. The
    // client sends its own calendar date and UTC offset; without them (curl, an
    // older client) we fall back to the server's local day, which is what this
    // route used to do unconditionally.
    const now = new Date();
    // A missing or malformed body is not an error here, just a fall back to the
    // server's day, so the 400 that `readJsonBody` builds is discarded.
    const parsed = await readJsonBody<{ localDate?: unknown; tzOffsetMinutes?: unknown }>(request);
    const localDate = parsed.ok ? parsed.body.localDate : undefined;
    const tzOffsetMinutes = parsed.ok ? parsed.body.tzOffsetMinutes : undefined;

    let startOfDay: Date;
    if (
      typeof localDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(localDate) &&
      typeof tzOffsetMinutes === 'number' &&
      Number.isInteger(tzOffsetMinutes) &&
      Math.abs(tzOffsetMinutes) <= 14 * 60
    ) {
      // `getTimezoneOffset()` is minutes to ADD to local time to reach UTC, so
      // local midnight is the UTC midnight of that date plus the offset.
      const [year, month, day] = localDate.split('-').map(Number);
      startOfDay = new Date(Date.UTC(year, month - 1, day) + tzOffsetMinutes * 60_000);
    } else {
      startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }

    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

    // Check if already recorded today
    const cookingHistoryCollection = await getCookingHistoryCollection();
    const existingToday = await cookingHistoryCollection.findOne({
      userId,
      recipeId: recipe._id,
      cookedAt: {
        $gte: startOfDay,
        $lt: endOfDay,
      },
    });

    if (existingToday) {
      return NextResponse.json({
        success: true,
        data: {
          message: 'Already recorded today',
          cookedAt: existingToday.cookedAt,
        },
      });
    }

    // Record cooking event
    const result = await cookingHistoryCollection.insertOne({
      userId,
      recipeId: recipe._id,
      cookedAt: now,
      createdAt: now,
    });

    if (!result.insertedId) {
      throw new Error('Failed to insert cooking history');
    }

    return NextResponse.json({
      success: true,
      data: {
        message: 'Cooking event recorded',
        cookedAt: now,
      },
    });
  } catch (error) {
    console.error('Cooking history record error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// DELETE /api/recipes/[slug]/cooking-history - Delete all cooking history for a recipe
export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;
    const userId = new ObjectId(gate.user.id);

    // Await params before using (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find recipe (only need its _id)
    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne(
      { slug } as Filter<IRecipe>,
      { projection: { _id: 1 } }
    );

    if (!recipe) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // Delete all cooking history for this recipe and user
    const cookingHistoryCollection = await getCookingHistoryCollection();
    const result = await cookingHistoryCollection.deleteMany({
      userId,
      recipeId: recipe._id,
    });

    return NextResponse.json({
      success: true,
      data: {
        message: 'Cooking history deleted',
        deletedCount: result.deletedCount,
      },
    });
  } catch (error) {
    console.error('Cooking history delete error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
