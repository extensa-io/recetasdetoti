import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/mongodb';
import { Recipe } from '@/types';

export async function POST(request: NextRequest) {
  try {
    const { query, limit = 10 } = await request.json();

    if (!query) {
      return NextResponse.json(
        { success: false, error: 'Query is required' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const recipes = db.collection<Recipe>('recipes');

    // For now, we'll use MongoDB's text search
    // In production, you'd implement vector embeddings and similarity search
    const results = await recipes
      .find(
        { $text: { $search: query } },
        { score: { $meta: 'textScore' } }
      )
      .sort({ score: { $meta: 'textScore' } })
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