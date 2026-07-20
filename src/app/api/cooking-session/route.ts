import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { Filter } from 'mongodb';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { getCookingSessionCollection } from '@/server/models/cooking-session.model';
import { getUserCollection } from '@/server/models/user.model';
import type { IRecipe } from '@/server/models/recipe.model';

// GET /api/cooking-session - List the current user's active cooking session
export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const usersCollection = await getUserCollection();
    const user = await usersCollection.findOne({ email: session.user.email });

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'User not found' },
        { status: 404 }
      );
    }

    // Join to recipes so the switcher bar has titles/slugs.
    // $unwind drops orphaned entries whose recipe was deleted.
    const cookingSessionCollection = await getCookingSessionCollection();
    const sessions = await cookingSessionCollection
      .aggregate([
        { $match: { userId: user._id } },
        { $sort: { startedAt: -1 } },
        {
          $lookup: {
            from: 'recipes',
            localField: 'recipeId',
            foreignField: '_id',
            as: 'recipe',
          },
        },
        { $unwind: '$recipe' },
        {
          $project: {
            _id: 0,
            recipeId: { $toString: '$recipeId' },
            slug: '$recipe.slug',
            title: '$recipe.title',
            cuisine: '$recipe.cuisine',
            difficulty: '$recipe.difficulty',
            startedAt: 1,
          },
        },
      ])
      .toArray();

    return NextResponse.json({ success: true, data: sessions });
  } catch (error) {
    console.error('Cooking session fetch error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// POST /api/cooking-session - Add a recipe to the session ("Start cooking")
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const slug = typeof body?.slug === 'string' ? body.slug : null;

    if (!slug) {
      return NextResponse.json(
        { success: false, error: 'Missing recipe slug' },
        { status: 400 }
      );
    }

    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne({ slug } as Filter<IRecipe>);

    if (!recipe) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    const usersCollection = await getUserCollection();
    const user = await usersCollection.findOne({ email: session.user.email });

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'User not found' },
        { status: 404 }
      );
    }

    const now = new Date();
    const cookingSessionCollection = await getCookingSessionCollection();
    await cookingSessionCollection.updateOne(
      { userId: user._id, recipeId: recipe._id },
      {
        $set: { updatedAt: now },
        $setOnInsert: { userId: user._id, recipeId: recipe._id, startedAt: now },
      },
      { upsert: true }
    );

    return NextResponse.json({
      success: true,
      message: 'Added to cooking session',
    });
  } catch (error) {
    console.error('Cooking session add error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// DELETE /api/cooking-session        - Clear the whole session
// DELETE /api/cooking-session?slug=x - Remove a single recipe ("Finish")
export async function DELETE(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const usersCollection = await getUserCollection();
    const user = await usersCollection.findOne({ email: session.user.email });

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'User not found' },
        { status: 404 }
      );
    }

    const cookingSessionCollection = await getCookingSessionCollection();
    const slug = request.nextUrl.searchParams.get('slug');

    if (slug) {
      const recipesCollection = await getRecipeCollection();
      const recipe = await recipesCollection.findOne({ slug } as Filter<IRecipe>);

      if (!recipe) {
        return NextResponse.json(
          { success: false, error: 'Recipe not found' },
          { status: 404 }
        );
      }

      const result = await cookingSessionCollection.deleteOne({
        userId: user._id,
        recipeId: recipe._id,
      });

      return NextResponse.json({
        success: true,
        message: 'Removed from cooking session',
        data: { deletedCount: result.deletedCount },
      });
    }

    const result = await cookingSessionCollection.deleteMany({
      userId: user._id,
    });

    return NextResponse.json({
      success: true,
      message: 'Cooking session cleared',
      data: { deletedCount: result.deletedCount },
    });
  } catch (error) {
    console.error('Cooking session delete error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
