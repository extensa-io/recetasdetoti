import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { getCookingHistoryCollection } from '@/server/models/cooking-history.model';
import { getUserCollection } from '@/server/models/user.model';
import { Filter } from 'mongodb';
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
    // Check authentication
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Await params before using (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find recipe
    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne({
      slug
    } as Filter<IRecipe>);

    if (!recipe) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // Get user
    const usersCollection = await getUserCollection();
    const user = await usersCollection.findOne({ email: session.user.email });

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'User not found' },
        { status: 404 }
      );
    }

    // Get cooking history
    const cookingHistoryCollection = await getCookingHistoryCollection();
    const history = await cookingHistoryCollection
      .find({
        userId: user._id,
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
    // Check authentication
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Await params before using (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find recipe
    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne({
      slug
    } as Filter<IRecipe>);

    if (!recipe) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // Get user
    const usersCollection = await getUserCollection();
    const user = await usersCollection.findOne({ email: session.user.email });

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'User not found' },
        { status: 404 }
      );
    }

    // Get today's date (start and end of day)
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

    // Check if already recorded today
    const cookingHistoryCollection = await getCookingHistoryCollection();
    const existingToday = await cookingHistoryCollection.findOne({
      userId: user._id,
      recipeId: recipe._id,
      cookedAt: {
        $gte: startOfDay,
        $lt: endOfDay,
      },
    });

    if (existingToday) {
      return NextResponse.json({
        success: true,
        message: 'Already recorded today',
        data: {
          cookedAt: existingToday.cookedAt,
        },
      });
    }

    // Record cooking event
    const result = await cookingHistoryCollection.insertOne({
      userId: user._id,
      recipeId: recipe._id,
      cookedAt: now,
      createdAt: now,
    });

    if (!result.insertedId) {
      throw new Error('Failed to insert cooking history');
    }

    return NextResponse.json({
      success: true,
      message: 'Cooking event recorded',
      data: {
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
    // Check authentication
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Await params before using (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find recipe
    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne({
      slug
    } as Filter<IRecipe>);

    if (!recipe) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // Get user
    const usersCollection = await getUserCollection();
    const user = await usersCollection.findOne({ email: session.user.email });

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'User not found' },
        { status: 404 }
      );
    }

    // Delete all cooking history for this recipe and user
    const cookingHistoryCollection = await getCookingHistoryCollection();
    const result = await cookingHistoryCollection.deleteMany({
      userId: user._id,
      recipeId: recipe._id,
    });

    return NextResponse.json({
      success: true,
      message: 'Cooking history deleted',
      data: {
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
