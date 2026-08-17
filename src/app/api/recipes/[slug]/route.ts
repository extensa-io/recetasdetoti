import { NextRequest, NextResponse } from 'next/server';
import { requireApproved, requireAdmin, isDenied } from '@/lib/api-guard';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { getUserRecipeProgressCollection } from '@/server/models/user-recipe-progress.model';
import { buildSearchText } from '@/lib/search-text';
import { EmbeddingService } from '@/server/services/embedding.service';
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
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;

    // Await params before using (Next.js 15 requirement)
    const { slug } = await context.params;

    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne(
      { slug } as Filter<IRecipe>,
      { projection: { 'embedding.vector': 0 } }
    );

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
    const gate = await requireAdmin();
    if (isDenied(gate)) return gate.response;

    // Await params before using (Next.js 15 requirement)
    const { slug } = await context.params;

    const updateData = await request.json();

    // Validate required fields
    if (!updateData.title || !updateData.content) {
      return NextResponse.json(
        { success: false, error: 'Title and content are required' },
        { status: 400 }
      );
    }

    // Clean up metadata - remove "Unknown" values
    if (updateData.cuisine === 'Unknown' || updateData.cuisine === 'unknown') {
      updateData.cuisine = null;
    }
    if (updateData.difficulty === 'Unknown' || updateData.difficulty === 'unknown') {
      updateData.difficulty = null;
    }

    // Remove fields that shouldn't be updated
    delete updateData._id;
    delete updateData.slug;
    delete updateData.createdAt;
    delete updateData.createdBy;

    const recipesCollection = await getRecipeCollection();

    // Get the current recipe to check whether anything the embedding card is
    // built from changed. The card covers metadata (cuisine, timings) as well as
    // title/content, so those fields are needed both to compare against and to
    // fall back on when the edit form omits them.
    const currentRecipe = await recipesCollection.findOne(
      { slug } as Filter<IRecipe>,
      {
        projection: {
          title: 1,
          content: 1,
          cuisine: 1,
          difficulty: 1,
          servings: 1,
          prepTime: 1,
          cookTime: 1,
          originalContent: 1,
          bilingualData: 1,
        },
      }
    );

    if (!currentRecipe) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // Any field feeding the embedding card or searchText invalidates the vector.
    const pick = <K extends keyof IRecipe>(field: K) =>
      (field in updateData ? updateData[field] : currentRecipe[field]) ?? null;

    const contentChanged = (
      ['title', 'content', 'cuisine', 'difficulty', 'servings', 'prepTime', 'cookTime'] as const
    ).some((field) => pick(field) !== (currentRecipe[field] ?? null));

    if (contentChanged) {
      try {
        const embeddingService = new EmbeddingService();
        const { embedding } = await embeddingService.generateRecipeEmbedding({
          title: updateData.title,
          content: updateData.content,
          cuisine: pick('cuisine') as string | null,
          difficulty: pick('difficulty') as string | null,
          servings: pick('servings') as string | null,
          prepTime: pick('prepTime') as string | null,
          cookTime: pick('cookTime') as string | null,
          originalContent: pick('originalContent') as string | null,
          bilingualData: pick('bilingualData') as IRecipe['bilingualData'] | null,
        });

        updateData.embedding = {
          vector: embedding,
          model: embeddingService.getModel(),
          createdAt: new Date(),
        };
        updateData.searchText = buildSearchText(updateData.title, updateData.content, {
          originalContent: pick('originalContent') as string | null,
          bilingualData: pick('bilingualData') as IRecipe['bilingualData'] | null,
        });
      } catch (error) {
        console.error('Error generating embeddings:', error);
        // Continue with update even if embeddings fail
      }
    }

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
      { success: false, error: error instanceof Error ? error.message : 'Failed to update recipe' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const gate = await requireAdmin();
    if (isDenied(gate)) return gate.response;

    // Await params before using (Next.js 15 requirement)
    const { slug } = await context.params;

    // Find the recipe first to get its _id (only field we need)
    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne(
      { slug } as Filter<IRecipe>,
      { projection: { _id: 1, slug: 1, title: 1 } }
    );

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
