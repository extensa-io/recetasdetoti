import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { getDb } from '@/lib/mongodb';
import { IRecipe } from '@/server/models/recipe.model';

export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const { query, limit = 10 } = await request.json();

    if (!query) {
      return NextResponse.json(
        { success: false, error: 'Query is required' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const recipes = db.collection<IRecipe>('recipes');

    // For now, we'll use MongoDB's text search
    // In production, you'd implement vector embeddings and similarity search
    const results = await recipes
      .find({ $text: { $search: query } })
      .project({ score: { $meta: 'textScore' } })
      .sort({ score: { $meta: 'textScore' } } as any)
      .limit(limit)
      .toArray();

    return NextResponse.json({
      success: true,
      data: {
        recipes: results,
        total: results.length,
        searchType: 'text', // Will be 'vector' when implemented
      },
    });
  } catch (error) {
    console.error('Vector search error:', error);
    return NextResponse.json(
      { success: false, error: 'Search failed' },
      { status: 500 }
    );
  }
}