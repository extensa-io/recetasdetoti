import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { UserRecipeProgressRepository } from '@/server/repositories/user-recipe-progress.repository';
import { Filter } from 'mongodb';
import type { IRecipe } from '@/server/models/recipe.model';

interface RouteContext {
  params: Promise<{
    slug: string;
  }>;
}

export async function GET(
  request: NextRequest,
  context: RouteContext
) {
  try {
    // Check authentication
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Await params (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find recipe by slug
    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne({
      slug,
    } as Filter<IRecipe>);

    if (!recipe || !recipe._id) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // Get user ID from session
    const userId = (session.user as any).id;
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'User ID not found in session' },
        { status: 401 }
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
    // Check authentication
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Await params (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find recipe by slug
    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne({
      slug,
    } as Filter<IRecipe>);

    if (!recipe || !recipe._id) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // Get user ID from session
    const userId = (session.user as any).id;
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'User ID not found in session' },
        { status: 401 }
      );
    }

    // Parse request body
    const body = await request.json();
    const { checkedIngredients, checkedSteps } = body;

    // Validate input
    if (!Array.isArray(checkedIngredients) || !Array.isArray(checkedSteps)) {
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
    // Check authentication
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Await params (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find recipe by slug
    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne({
      slug,
    } as Filter<IRecipe>);

    if (!recipe || !recipe._id) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // Get user ID from session
    const userId = (session.user as any).id;
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'User ID not found in session' },
        { status: 401 }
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
