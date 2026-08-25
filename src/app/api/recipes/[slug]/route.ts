import { NextRequest, NextResponse } from 'next/server';
import { requireApproved, requireAdmin, isDenied, readJsonBody } from '@/lib/api-guard';
import { rateLimit } from '@/lib/rate-limit';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { getUserRecipeProgressCollection } from '@/server/models/user-recipe-progress.model';
import { getCookingSessionCollection } from '@/server/models/cooking-session.model';
import { getCookingHistoryCollection } from '@/server/models/cooking-history.model';
import { buildSearchText } from '@/lib/search-text';
import { EmbeddingService } from '@/server/services/embedding.service';
import { Filter } from 'mongodb';
import type { IRecipe } from '@/server/models/recipe.model';

interface RouteContext {
  params: Promise<{
    slug: string;
  }>;
}

/**
 * The only fields this route will write from a request body.
 *
 * An allowlist rather than a blocklist: the previous version `$set` the whole
 * body minus four keys, so an admin could overwrite `embedding`, `language` or
 * `bilingualData` directly and desynchronise the vector from the text. Those
 * are derived here, never accepted.
 */
const EDITABLE_FIELDS = [
  'title',
  'content',
  'difficulty',
  'cuisine',
  'servings',
  'prepTime',
  'cookTime',
] as const;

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

    // This path can call Voyage to re-embed, so it needs the same
    // denial-of-wallet guard as the other AI-backed routes.
    if (!rateLimit(`recipe-update:${gate.user.id}`, 60, 60 * 60 * 1000).allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many recipe edits. Please try again later.' },
        { status: 429 }
      );
    }

    const parsed = await readJsonBody<Record<string, unknown>>(request);
    if (!parsed.ok) return parsed.response;

    // Copy only the editable fields across; everything else in the body is
    // ignored rather than written.
    const updateData: Record<string, unknown> = {};
    for (const field of EDITABLE_FIELDS) {
      if (field in parsed.body) updateData[field] = parsed.body[field];
    }

    // Validate required fields
    if (
      typeof updateData.title !== 'string' ||
      !updateData.title.trim() ||
      typeof updateData.content !== 'string' ||
      !updateData.content.trim()
    ) {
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

    const title = updateData.title;
    const content = updateData.content;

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
          title,
          content,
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
        updateData.searchText = buildSearchText(title, content, {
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

    // Delete every record that references this recipe. Leaving any of these
    // behind orphans rows that outlive their recipe: the cooking-session
    // aggregation hides that with a `$unwind`, but cooking history does not.
    const [progressCollection, sessionCollection, historyCollection] = await Promise.all([
      getUserRecipeProgressCollection(),
      getCookingSessionCollection(),
      getCookingHistoryCollection(),
    ]);
    await Promise.all([
      progressCollection.deleteMany({ recipeId: recipe._id }),
      sessionCollection.deleteMany({ recipeId: recipe._id }),
      historyCollection.deleteMany({ recipeId: recipe._id }),
    ]);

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
