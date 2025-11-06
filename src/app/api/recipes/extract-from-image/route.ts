import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { anthropic } from '@/lib/anthropic';

// POST /api/recipes/extract-from-image - Extract recipe text from image using Claude Vision
export async function POST(request: NextRequest) {
  try {
    // Check authentication
    const session = await getServerSession(authOptions);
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
    const { images } = body;

    if (!images || !Array.isArray(images) || images.length === 0) {
      return NextResponse.json(
        { success: false, error: 'At least one image is required' },
        { status: 400 }
      );
    }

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
    }

    // Prepare content for Claude with images
    const content: any[] = [
      {
        type: 'text',
        text: `You are a recipe extraction assistant. Extract ALL recipe information from ${images.length > 1 ? 'these images' : 'this image'}.

IMPORTANT INSTRUCTIONS:
1. Extract the complete recipe text exactly as it appears
2. Preserve ALL details: ingredients with quantities, step-by-step instructions, notes, timing, etc.
3. If the recipe spans multiple images, combine them into a single coherent recipe
4. The first line MUST be the recipe title
5. Format the output as plain text with the recipe title on the first line
6. Do NOT add any introductions, explanations, or extra text
7. Do NOT format as markdown or add headers
8. Just extract the recipe text exactly as written

If you cannot read the image or it doesn't contain a recipe, respond with exactly: "ERROR: Unable to extract recipe from image"

Extract the recipe now:`,
      },
    ];

    // Add all images
    for (const img of images) {
      content.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: img.mediaType,
          data: img.data,
        },
      });
    }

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
          error: `AI vision processing failed: ${error.message || 'Could not process images'}`,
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
          error: extractedText || 'Failed to extract recipe from image. Please ensure the image is clear and contains a recipe.',
        },
        { status: 400 }
      );
    }

    // Return extracted text
    return NextResponse.json({
      success: true,
      data: {
        extractedText: extractedText.trim(),
        imageCount: images.length,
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
