import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { anthropic } from '@/lib/anthropic';

export async function POST(request: NextRequest) {
  try {
    // Check authentication and admin
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const isAdmin = (session.user as any)?.authorization?.isAdmin === true;
    if (!isAdmin) {
      return NextResponse.json(
        { success: false, error: 'Admin access required' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { url } = body;

    if (!url || typeof url !== 'string') {
      return NextResponse.json(
        { success: false, error: 'URL is required' },
        { status: 400 }
      );
    }

    // Validate URL format
    let validUrl: URL;
    try {
      validUrl = new URL(url);
      if (!['http:', 'https:'].includes(validUrl.protocol)) {
        throw new Error('Invalid protocol');
      }
    } catch (error) {
      return NextResponse.json(
        { success: false, error: 'Invalid URL format. Please provide a valid http:// or https:// URL.' },
        { status: 400 }
      );
    }

    // Fetch the webpage content
    let htmlContent: string;
    try {
      const fetchResponse = await fetch(validUrl.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        },
        signal: AbortSignal.timeout(15000), // 15 second timeout
      });

      if (!fetchResponse.ok) {
        return NextResponse.json(
          {
            success: false,
            error: `Failed to fetch URL: ${fetchResponse.status} ${fetchResponse.statusText}`,
          },
          { status: 400 }
        );
      }

      htmlContent = await fetchResponse.text();

      // Check if content is too large (limit to 1MB)
      if (htmlContent.length > 1024 * 1024) {
        htmlContent = htmlContent.substring(0, 1024 * 1024);
      }
    } catch (error: any) {
      console.error('URL fetch error:', error);
      return NextResponse.json(
        {
          success: false,
          error: `Failed to fetch URL: ${error.message || 'Network error or timeout'}`,
        },
        { status: 400 }
      );
    }

    // Use Claude to extract recipe from HTML content
    let extractionResponse;
    try {
      extractionResponse = await anthropic.messages.create({
        model: 'claude-sonnet-4-5',
        max_tokens: 4000,
        messages: [
          {
            role: 'user',
            content: `You are a recipe extraction assistant. Extract the recipe from the following webpage HTML content.

IMPORTANT INSTRUCTIONS:
1. Extract ONLY the recipe content (title, ingredients, instructions, etc.)
2. Ignore navigation menus, advertisements, comments, related recipes, and other non-recipe content
3. The first line MUST be the recipe title
4. Preserve ALL recipe details: ingredients with quantities, step-by-step instructions, notes, cook times, servings, etc.
5. Format as plain text with clear sections
6. Do NOT add any introductions, explanations, or extra text
7. Do NOT format as markdown or add headers
8. Just extract the recipe text as written on the page

If you cannot find a recipe in the content, respond with exactly: "ERROR: No recipe found on this page"

HTML content from ${validUrl.hostname}:

${htmlContent}`,
          },
        ],
      });
    } catch (error: any) {
      console.error('Anthropic API extraction error:', error);
      return NextResponse.json(
        {
          success: false,
          error: `AI extraction failed: ${error.message || 'Could not extract recipe from webpage'}`,
        },
        { status: 500 }
      );
    }

    const extractedText = extractionResponse.content[0].type === 'text'
      ? extractionResponse.content[0].text
      : '';

    if (!extractedText || extractedText.startsWith('ERROR:')) {
      return NextResponse.json(
        {
          success: false,
          error: extractedText || 'Failed to extract recipe from webpage. Please ensure the URL contains a recipe.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        extractedText: extractedText.trim(),
        sourceUrl: url,
        sourceDomain: validUrl.hostname,
      },
    });
  } catch (error) {
    console.error('URL extraction error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to extract recipe from URL',
      },
      { status: 500 }
    );
  }
}
