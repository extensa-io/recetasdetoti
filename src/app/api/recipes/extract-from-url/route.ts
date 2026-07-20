import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, isDenied } from '@/lib/api-guard';
import { rateLimit } from '@/lib/rate-limit';
import { anthropic } from '@/lib/anthropic';
import { assertPublicUrl, safeFetch, SsrfError } from '@/lib/ssrf';

function stripHtmlToText(html: string): string {
  // Remove script, style, nav, footer, header blocks entirely
  let text = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '')
    .replace(/<header[\s\S]*?<\/header>/gi, '')
    .replace(/<aside[\s\S]*?<\/aside>/gi, '');

  // Replace block-level tags with newlines to preserve structure
  text = text.replace(/<\/(p|div|li|h[1-6]|br|tr|td|th)>/gi, '\n');

  // Strip remaining tags
  text = text.replace(/<[^>]+>/g, '');

  // Decode common HTML entities
  text = text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');

  // Collapse excessive whitespace/blank lines
  text = text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

  // Limit to ~100k characters to stay well within token limits
  if (text.length > 100_000) {
    text = text.substring(0, 100_000);
  }

  return text;
}

export async function POST(request: NextRequest) {
  try {
    const gate = await requireAdmin();
    if (isDenied(gate)) return gate.response;

    if (!rateLimit(`extract-url:${gate.user.id}`, 30, 60 * 60 * 1000).allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many URL imports. Please try again later.' },
        { status: 429 }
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

    // Validate URL format and reject internal/private targets (SSRF guard).
    let validUrl: URL;
    try {
      validUrl = await assertPublicUrl(url);
    } catch (error) {
      const message = error instanceof SsrfError
        ? error.message
        : 'Invalid URL format. Please provide a valid http:// or https:// URL.';
      return NextResponse.json(
        { success: false, error: message },
        { status: 400 }
      );
    }

    // Fetch the webpage content (redirects re-validated by safeFetch).
    let htmlContent: string;
    try {
      const fetchResponse = await safeFetch(validUrl.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        },
        timeoutMs: 15000,
      });

      if (!fetchResponse.ok) {
        const fetchErrorMessage = (() => {
          switch (fetchResponse.status) {
            case 401: return 'This page requires a login. Try copying the recipe text manually instead.';
            case 402: return 'This page is behind a paywall. Try a free recipe site like allrecipes.com or food.com.';
            case 403: return 'This website blocked the request. Try copying the recipe text manually instead.';
            case 404: return 'Page not found. Please double-check the URL and try again.';
            case 429: return 'The website is rate-limiting requests. Please wait a moment and try again.';
            default:
              if (fetchResponse.status >= 500) return 'The recipe website is currently unavailable. Please try again later.';
              return `The website returned an error (${fetchResponse.status}). Please try a different URL.`;
          }
        })();
        return NextResponse.json(
          { success: false, error: fetchErrorMessage },
          { status: 400 }
        );
      }

      const rawHtml = await fetchResponse.text();
      htmlContent = stripHtmlToText(rawHtml);
    } catch (error: any) {
      console.error('URL fetch error:', error);
      const isTimeout = error?.name === 'TimeoutError' || error?.message?.includes('timeout');
      return NextResponse.json(
        {
          success: false,
          error: isTimeout
            ? 'The website took too long to respond. Please try again or use a different URL.'
            : 'Could not reach the website. Please check the URL and try again.',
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
8. If the page shows the recipe in TWO languages side by side (e.g. Italian and English columns), extract ONLY the non-English version (the original language). Do NOT merge or interleave both languages.
9. Otherwise extract the recipe text as written on the page

If you cannot find a recipe in the content, respond with exactly: "ERROR: No recipe found on this page"

Page text content from ${validUrl.hostname}:

${htmlContent}`,
          },
        ],
      });
    } catch (error: any) {
      console.error('Anthropic API extraction error:', error);
      return NextResponse.json(
        {
          success: false,
          error: 'Recipe extraction failed. Please try again or paste the recipe text manually.',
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
          error: 'No recipe found on this page. Make sure the URL points directly to a recipe, then try again.',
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
