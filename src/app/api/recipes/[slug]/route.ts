import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { getUserRecipeProgressCollection } from '@/server/models/user-recipe-progress.model';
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
    const session = await auth();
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

// Helper function to generate embeddings
async function generateEmbeddings(text: string): Promise<number[]> {
  const voyageApiKey = process.env.VOYAGE_API_KEY;
  if (!voyageApiKey) {
    throw new Error('VOYAGE_API_KEY not configured');
  }

  const response = await fetch('https://api.voyageai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${voyageApiKey}`,
    },
    body: JSON.stringify({
      input: text,
      model: 'voyage-large-2',
      input_type: 'document',
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Voyage AI API error: ${error}`);
  }

  const data = await response.json();
  return data.data[0].embedding;
}

export async function PUT(
  request: NextRequest,
  context: RouteContext
) {
  try {
    // Check authentication
    const session = await auth();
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

    // Get current recipe to check if content changed
    const currentRecipe = await recipesCollection.findOne({
      slug
    } as Filter<IRecipe>);

    if (!currentRecipe) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    // Check if title or content changed - if so, regenerate embeddings
    const contentChanged =
      updateData.title !== currentRecipe.title ||
      updateData.content !== currentRecipe.content;

    if (contentChanged) {
      try {
        const embeddingText = `${updateData.title}\n${updateData.content}`;
        const embedding = await generateEmbeddings(embeddingText);

        updateData.embedding = {
          vector: embedding,
          model: 'voyage-large-2',
          createdAt: new Date(),
        };
        updateData.searchText = embeddingText
          .replace(/#{1,6}\s+/g, '')
          .replace(/\*{1,2}(.*?)\*{1,2}/g, '$1')
          .replace(/\[(.*?)\]\(.*?\)/g, '$1')
          .replace(/`(.*?)`/g, '$1')
          .replace(/[-*+]\s+/g, '')
          .replace(/\d+\.\s+/g, '')
          .replace(/\n/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase();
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
    // Check authentication
    const session = await auth();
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
