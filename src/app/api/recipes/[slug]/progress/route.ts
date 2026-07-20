import { NextRequest, NextResponse } from 'next/server';
import { requireApproved, isDenied } from '@/lib/api-guard';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { UserRecipeProgressRepository } from '@/server/repositories/user-recipe-progress.repository';
import { Filter } from 'mongodb';
import type { IRecipe } from '@/server/models/recipe.model';

interface RouteContext {
  params: Promise<{
    slug: string;
  }>;
}

// Progress arrays are checkbox indices: bounded arrays of non-negative integers.
const MAX_PROGRESS_ITEMS = 500;
function isIndexArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_PROGRESS_ITEMS &&
    value.every((n) => Number.isInteger(n) && n >= 0 && n < 10_000)
  );
}

export async function GET(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;
    const userId = gate.user.id;

    // Await params (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find recipe by slug (only need its _id)
    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne(
      { slug } as Filter<IRecipe>,
      { projection: { _id: 1 } }
    );

    if (!recipe || !recipe._id) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // Get progress
    const progressRepo = new UserRecipeProgressRepository();
    const progress = await progressRepo.findByUserAndRecipe(userId, recipe._id);

    return NextResponse.json({
      success: true,
      data: progress || {
        checkedIngredients: [],
        checkedSteps: [],
      },
    });
  } catch (error) {
    console.error('Get recipe progress error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;
    const userId = gate.user.id;

    // Await params (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find recipe by slug (only need its _id)
    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne(
      { slug } as Filter<IRecipe>,
      { projection: { _id: 1 } }
    );

    if (!recipe || !recipe._id) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // Parse request body
    const body = await request.json();
    const { checkedIngredients, checkedSteps } = body;

    // Validate input: arrays of non-negative integers only
    if (!isIndexArray(checkedIngredients) || !isIndexArray(checkedSteps)) {
      return NextResponse.json(
        { success: false, error: 'Invalid request body' },
        { status: 400 }
      );
    }

    // Upsert progress
    const progressRepo = new UserRecipeProgressRepository();
    const progress = await progressRepo.upsertProgress(
      userId,
      recipe._id,
      checkedIngredients,
      checkedSteps
    );

    return NextResponse.json({
      success: true,
      data: progress,
    });
  } catch (error) {
    console.error('Update recipe progress error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;
    const userId = gate.user.id;

    // Await params (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find recipe by slug (only need its _id)
    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne(
      { slug } as Filter<IRecipe>,
      { projection: { _id: 1 } }
    );

    if (!recipe || !recipe._id) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // Delete progress
    const progressRepo = new UserRecipeProgressRepository();
    const deleted = await progressRepo.deleteByUserAndRecipe(userId, recipe._id);

    return NextResponse.json({
      success: true,
      data: { deleted },
    });
  } catch (error) {
    console.error('Delete recipe progress error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
