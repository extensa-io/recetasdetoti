import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { searchRecipesFullText } from '@/server/models/recipe.model';

/**
 * GET /api/search/fulltext?q=query&cuisine=italian&difficulty=easy&tags=pasta,main&limit=20&skip=0
 *
 * Full-text search using Atlas Search with fuzzy matching
 * Requires: recipe_search_index on MongoDB Atlas
 */
export async function GET(request: NextRequest) {
  try {
    // Check authentication
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Extract query parameters
    const searchParams = request.nextUrl.searchParams;
    const query = searchParams.get('q') || '';
    const cuisine = searchParams.get('cuisine') || undefined;
    const difficulty = searchParams.get('difficulty') || undefined;
    const tagsParam = searchParams.get('tags');
    const tags = tagsParam ? tagsParam.split(',').map(t => t.trim()) : undefined;
    const limit = parseInt(searchParams.get('limit') || '10', 10);
    const skip = parseInt(searchParams.get('skip') || '0', 10);

    // Validate query
    if (!query.trim()) {
      return NextResponse.json(
        { success: false, error: 'Search query is required' },
        { status: 400 }
      );
    }

    // Perform search
    const results = await searchRecipesFullText(query, {
      cuisine,
      difficulty,
      tags,
      limit: Math.min(limit, 100), // Cap at 100 results
      skip: Math.max(skip, 0),
    });

    return NextResponse.json({
      success: true,
      data: {
        results,
        query,
        filters: { cuisine, difficulty, tags },
        pagination: { limit, skip, count: results.length },
      },
    });
  } catch (error: any) {
    console.error('Full-text search error:', error);

    // Check for Atlas-specific errors
    if (error.message?.includes('not supported') || error.codeName === 'CommandNotSupported') {
      return NextResponse.json(
        {
          success: false,
          error: 'Atlas Search is not available. Make sure you are connected to MongoDB Atlas and the search index exists.',
        },
        { status: 503 }
      );
    }

    if (error.message?.includes('index') || error.codeName === 'IndexNotFound') {
      return NextResponse.json(
        {
          success: false,
          error: 'Search index not found. Run "tsx --env-file=.env scripts/create-atlas-indexes.ts" to create it.',
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { success: false, error: 'Search failed' },
      { status: 500 }
    );
  }
}
