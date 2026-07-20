import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { anthropic } from '@/lib/anthropic';

// POST /api/recipes/extract-from-image - Extract recipe text from image using Claude Vision
export async function POST(request: NextRequest) {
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

    const body = await request.json();
    const { images, pdf } = body;

    // Exactly one source: either a PDF document or one-to-five images.
    const hasImages = Array.isArray(images) && images.length > 0;
    const hasPdf = pdf && typeof pdf === 'object';

    if (hasImages && hasPdf) {
      return NextResponse.json(
        { success: false, error: 'Provide either images or a PDF, not both' },
        { status: 400 }
      );
    }

    if (!hasImages && !hasPdf) {
      return NextResponse.json(
        { success: false, error: 'At least one image or a PDF is required' },
        { status: 400 }
      );
    }

    // The source noun for prompt/error wording.
    const sourceLabel = hasPdf
      ? 'this PDF'
      : images.length > 1
        ? 'these images'
        : 'this image';

    // Build the document/image content blocks for Claude.
    const mediaBlocks: any[] = [];

    if (hasPdf) {
      if (!pdf.data || pdf.mediaType !== 'application/pdf') {
        return NextResponse.json(
          { success: false, error: 'Invalid PDF data format' },
          { status: 400 }
        );
      }
      mediaBlocks.push({
        type: 'document',
        source: {
          type: 'base64',
          media_type: 'application/pdf',
          data: pdf.data,
        },
      });
    } else {
      if (images.length > 5) {
        return NextResponse.json(
          { success: false, error: 'Maximum 5 images allowed' },
          { status: 400 }
        );
      }

      // Validate image data
      for (const img of images) {
        if (!img.data || !img.mediaType) {
          return NextResponse.json(
            { success: false, error: 'Invalid image data format' },
            { status: 400 }
          );
        }
        // Check if it's a valid media type
        const validTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
        if (!validTypes.includes(img.mediaType)) {
          return NextResponse.json(
            { success: false, error: `Unsupported image type: ${img.mediaType}. Supported: JPEG, PNG, GIF, WebP` },
            { status: 400 }
          );
        }

        mediaBlocks.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: img.mediaType,
            data: img.data,
          },
        });
      }
    }

    // Prepare content for Claude with the recipe source
    const content: any[] = [
      {
        type: 'text',
        text: `You are a recipe extraction assistant. Extract ALL recipe information from ${sourceLabel}.

IMPORTANT INSTRUCTIONS:
1. Extract the complete recipe text exactly as it appears
2. Preserve ALL details: ingredients with quantities, step-by-step instructions, notes, timing, etc.
3. If the recipe spans multiple images or PDF pages, combine them into a single coherent recipe
4. The first line MUST be the recipe title
5. Format the output as plain text with the recipe title on the first line
6. Do NOT add any introductions, explanations, or extra text
7. Do NOT format as markdown or add headers
8. Just extract the recipe text exactly as written

If you cannot read the ${hasPdf ? 'PDF' : 'image'} or it doesn't contain a recipe, respond with exactly: "ERROR: Unable to extract recipe from ${hasPdf ? 'PDF' : 'image'}"

Extract the recipe now:`,
      },
      ...mediaBlocks,
    ];

    // Call Claude Vision API
    let visionResponse;
    try {
      visionResponse = await anthropic.messages.create({
        model: 'claude-sonnet-4-5',
        max_tokens: 4000,
        messages: [
          {
            role: 'user',
            content,
          },
        ],
      });
    } catch (error: any) {
      console.error('Anthropic Vision API error:', error);
      return NextResponse.json(
        {
          success: false,
          error: `AI vision processing failed: ${error.message || `Could not process ${hasPdf ? 'PDF' : 'images'}`}`,
        },
        { status: 500 }
      );
    }

    const extractedText = visionResponse.content[0].type === 'text'
      ? visionResponse.content[0].text
      : '';

    if (!extractedText || extractedText.startsWith('ERROR:')) {
      return NextResponse.json(
        {
          success: false,
          error: extractedText || `Failed to extract recipe from ${hasPdf ? 'PDF' : 'image'}. Please ensure the ${hasPdf ? 'PDF' : 'image'} is clear and contains a recipe.`,
        },
        { status: 400 }
      );
    }

    // Return extracted text
    return NextResponse.json({
      success: true,
      data: {
        extractedText: extractedText.trim(),
        imageCount: hasPdf ? 0 : images.length,
        source: hasPdf ? 'pdf' : 'image',
      },
    });
  } catch (error) {
    console.error('Image extraction error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to extract recipe from image',
      },
      { status: 500 }
    );
  }
}
