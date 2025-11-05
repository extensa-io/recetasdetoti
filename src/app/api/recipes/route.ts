import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { getDb } from '@/lib/mongodb';
import { Recipe, SearchRequest } from '@/types';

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

    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q') || '';
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '10');
    const cuisine = searchParams.get('cuisine');
    const difficulty = searchParams.get('difficulty');

    const db = await getDb();
    const recipes = db.collection<Recipe>('recipes');

    // Build search filter
    const filter: any = {};
    
    if (query) {
      filter.$text = { $search: query };
    }
    
    if (cuisine) {
      filter.cuisine = cuisine;
    }
    
    if (difficulty) {
      filter.difficulty = difficulty;
    }

    const skip = (page - 1) * limit;
    
    const [recipesResult, total] = await Promise.all([
      recipes
        .find(filter)
        .sort(query ? { score: { $meta: 'textScore' } } : { createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      recipes.countDocuments(filter),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        recipes: recipesResult,
        total,
        page,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Recipe search error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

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

    const recipeData = await request.json();

    // Basic validation
    if (!recipeData.title || !recipeData.ingredients || !recipeData.instructions) {
      return NextResponse.json(
        { success: false, error: 'Title, ingredients, and instructions are required' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const recipes = db.collection<Recipe>('recipes');

    const recipe: Omit<Recipe, '_id'> = {
      ...recipeData,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await recipes.insertOne(recipe);

    return NextResponse.json({
      success: true,
      data: {
        id: result.insertedId,
        ...recipe,
      },
    });
  } catch (error) {
    console.error('Recipe creation error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}