import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { searchRecipesHybrid } from '@/server/models/recipe.model';
import { EmbeddingService } from '@/server/services/embedding.service';

/**
 * GET /api/search?q=query&cuisine=italian&difficulty=easy&limit=10
 *
 * Hybrid search combining vector search and full-text search via $scoreFusion.
 * Requires: recipe_vector_index and recipe_search_index on MongoDB Atlas 8.0+
 * Requires: VOYAGE_API_KEY environment variable
 */
export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const searchParams = request.nextUrl.searchParams;
    const query = searchParams.get('q') || '';
    const cuisine = searchParams.get('cuisine') || undefined;
    const difficulty = searchParams.get('difficulty') || undefined;
    const limit = Math.min(parseInt(searchParams.get('limit') || '10', 10), 100);

    if (!query.trim()) {
      return NextResponse.json({ success: false, error: 'Search query is required' }, { status: 400 });
    }

    if (!process.env.VOYAGE_API_KEY) {
      return NextResponse.json(
        { success: false, error: 'Search is not configured. VOYAGE_API_KEY is missing.' },
        { status: 503 }
      );
    }

    const embeddingService = new EmbeddingService();
    const { embedding: queryVector } = await embeddingService.generateQueryEmbedding(query);

    const results = await searchRecipesHybrid(query, queryVector, { cuisine, difficulty, limit });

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
    const message: string = error?.message ?? String(error);
    console.error('Hybrid search error:', { message, codeName: error?.codeName, code: error?.code, error });

    const isAtlasUnsupported =
      error?.codeName === 'CommandNotSupported' ||
      message.includes('not supported') ||
      message.includes('$scoreFusion') ||
      message.includes('$rankFusion') ||
      message.includes("Unrecognized pipeline stage name") ||
      message.includes('unknown top level operator');

    if (isAtlasUnsupported) {
      return NextResponse.json(
        { success: false, error: 'Hybrid search is not available on this cluster. MongoDB Atlas 8.0+ required.' },
        { status: 503 }
      );
    }

    const isIndexMissing =
      error?.codeName === 'IndexNotFound' ||
      message.includes('index');

    if (isIndexMissing) {
      return NextResponse.json(
        { success: false, error: 'Search index not found. Run scripts/create-atlas-indexes.ts to create it.' },
        { status: 503 }
      );
    }

    return NextResponse.json({ success: false, error: message || 'Search failed' }, { status: 500 });
  }
}
