import { NextRequest, NextResponse } from 'next/server';
import { requireApproved, isDenied, readJsonBody } from '@/lib/api-guard';
import { rateLimit } from '@/lib/rate-limit';
import { generateRecipeResponse } from '@/lib/anthropic';
import { getRecipeCollection } from '@/server/models/recipe.model';

const MAX_MESSAGE_LENGTH = 2000;

export async function POST(request: NextRequest) {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;

    // Rate limit AI calls: 20 per minute per user (denial-of-wallet guard).
    if (!rateLimit(`ai-chat:${gate.user.id}`, 20, 60 * 1000).allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many requests. Please slow down.' },
        { status: 429 }
      );
    }

    const parsed = await readJsonBody<{ message?: unknown; includeContext?: unknown }>(request);
    if (!parsed.ok) return parsed.response;
    const { message, includeContext = true } = parsed.body;

    if (!message || typeof message !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Message is required' },
        { status: 400 }
      );
    }
    if (message.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json(
        { success: false, error: 'Message is too long' },
        { status: 400 }
      );
    }

    let context = '';

    if (includeContext) {
      // Full-text search for relevant recipes to ground the response.
      const recipes = await getRecipeCollection();
      const relevantRecipes = await recipes
        .find(
          { $text: { $search: message } },
          { projection: { title: 1, content: 1 } }
        )
        .limit(3)
        .toArray();

      if (relevantRecipes.length > 0) {
        context = relevantRecipes
          .map((recipe) => `Recipe: ${recipe.title}\n${recipe.content}`)
          .join('\n\n');
      }
    }

    const response = await generateRecipeResponse(message, context);

    return NextResponse.json({
      success: true,
      data: {
        response,
        contextUsed: !!context,
      },
    });
  } catch (error) {
    console.error('AI chat error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to generate AI response' },
      { status: 500 }
    );
  }
}
