import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { generateRecipeResponse } from '@/lib/anthropic';
import { getDb } from '@/lib/mongodb';
import { Recipe } from '@/types';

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

    const { message, includeContext = true } = await request.json();

    if (!message) {
      return NextResponse.json(
        { success: false, error: 'Message is required' },
        { status: 400 }
      );
    }

    let context = '';
    
    if (includeContext) {
      // Search for relevant recipes to provide context
      const db = await getDb();
      const recipes = db.collection<Recipe>('recipes');
      
      // Simple text search for context (in production, you'd use vector similarity)
      const relevantRecipes = await recipes
        .find({ $text: { $search: message } })
        .limit(3)
        .toArray();

      if (relevantRecipes.length > 0) {
        context = relevantRecipes
          .map(recipe => `Recipe: ${recipe.title}\nIngredients: ${recipe.ingredients.join(', ')}\nInstructions: ${recipe.instructions.join(' ')}`)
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