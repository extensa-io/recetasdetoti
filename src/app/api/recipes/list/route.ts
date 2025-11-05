import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { getRecipeCollection } from '@/server/models/recipe.model';

export async function GET(request: NextRequest) {
  try {
    // Check authentication
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Get recipes collection
    const recipesCollection = await getRecipeCollection();

    // Fetch 10 recipes alphabetically, exclude embedding vector
    const recipes = await recipesCollection
      .find({})
      .project({
        title: 1,
        _id: 1,
        difficulty: 1,
        cuisine: 1,
        'embedding.model': 1,
        'embedding.createdAt': 1
      })
      .sort({ title: 1 })
      .limit(10)
      .toArray();

    return NextResponse.json({
      success: true,
      data: recipes,
    });
  } catch (error) {
    console.error('Recipe list fetch error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
