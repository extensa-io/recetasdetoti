import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { searchRecipesVector } from '@/server/models/recipe.model';
import { EmbeddingService } from '@/server/services/embedding.service';

/**
 * GET /api/search/semantic?q=query&cuisine=italian&difficulty=easy&limit=10
 *
 * Semantic search using Vector Search with embeddings
 * Requires: recipe_vector_index on MongoDB Atlas
 * Requires: VOYAGE_API_KEY environment variable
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
    const limit = parseInt(searchParams.get('limit') || '10', 10);

    // Validate query
    if (!query.trim()) {
      return NextResponse.json(
        { success: false, error: 'Search query is required' },
        { status: 400 }
      );
    }

    // Check for Voyage API key
    if (!process.env.VOYAGE_API_KEY) {
      return NextResponse.json(
        {
          success: false,
          error: 'Vector search is not configured. VOYAGE_API_KEY is missing.',
        },
        { status: 503 }
      );
    }

    // Generate embedding for the query
    const embeddingService = new EmbeddingService();
    let embeddingResult;

    try {
      embeddingResult = await embeddingService.generateRecipeEmbedding(query);
    } catch (embeddingError: any) {
      console.error('Embedding generation error:', embeddingError);
      return NextResponse.json(
        {
          success: false,
          error: 'Failed to generate query embedding',
        },
        { status: 500 }
      );
    }

    // Perform vector search
    const results = await searchRecipesVector(embeddingResult.embedding, {
      cuisine,
      difficulty,
      limit: Math.min(limit, 100), // Cap at 100 results
    });

    return NextResponse.json({
      success: true,
      data: {
        results,
        query,
        filters: { cuisine, difficulty },
        pagination: { limit, count: results.length },
      },
    });
  } catch (error: any) {
    console.error('Semantic search error:', error);

    // Check for Atlas-specific errors
    if (error.message?.includes('not supported') || error.codeName === 'CommandNotSupported') {
      return NextResponse.json(
        {
          success: false,
          error: 'Vector Search is not available. Make sure you are connected to MongoDB Atlas and the search index exists.',
        },
        { status: 503 }
      );
    }

    if (error.message?.includes('index') || error.codeName === 'IndexNotFound') {
      return NextResponse.json(
        {
          success: false,
          error: 'Vector search index not found. Run "tsx --env-file=.env scripts/create-atlas-indexes.ts" to create it.',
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
