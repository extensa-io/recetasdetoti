import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { getUserRecipeProgressCollection } from '@/server/models/user-recipe-progress.model';
import { Filter } from 'mongodb';
import type { IRecipe } from '@/server/models/recipe.model';

interface RouteContext {
  params: {
    slug: string;
  };
}

export async function GET(
  request: NextRequest,
  context: RouteContext
) {
  try {
    // Check authentication
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Await params before using (Next.js 15 requirement)
    const { slug } = await context.params;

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

    return NextResponse.json({
      success: true,
      data: recipe,
    });
  } catch (error) {
    console.error('Recipe fetch error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  context: RouteContext
) {
  try {
    // Check authentication
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Await params before using (Next.js 15 requirement)
    const { slug } = await context.params;

    const updateData = await request.json();

    // Remove fields that shouldn't be updated
    delete updateData._id;
    delete updateData.slug;
    delete updateData.createdAt;

    const recipesCollection = await getRecipeCollection();
    const result = await recipesCollection.findOneAndUpdate(
      { slug } as Filter<IRecipe>,
      {
        $set: {
          ...updateData,
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after' }
    );

    if (!result) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    console.error('Recipe update error:', error);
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

    // Check if user is admin
    const isAdmin = (session.user as any)?.authorization?.isAdmin === true;
    if (!isAdmin) {
      return NextResponse.json(
        { success: false, error: 'Admin access required' },
        { status: 403 }
      );
    }

    // Await params before using (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find the recipe first to get its _id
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

    // Delete all associated progress records
    const progressCollection = await getUserRecipeProgressCollection();
    await progressCollection.deleteMany({ recipeId: recipe._id });

    // Delete the recipe
    const result = await recipesCollection.deleteOne({ _id: recipe._id });

    if (result.deletedCount === 0) {
      throw new Error('Failed to delete recipe from database');
    }

    return NextResponse.json({
      success: true,
      data: {
        slug: recipe.slug,
        title: recipe.title,
        message: 'Recipe deleted successfully',
      },
    });
  } catch (error) {
    console.error('Recipe deletion error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to delete recipe',
      },
      { status: 500 }
    );
  }
}
