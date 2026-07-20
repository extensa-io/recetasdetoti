import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireApproved, isDenied, ok, fail } from '@/lib/api-guard';
import { rateLimit } from '@/lib/rate-limit';
import { getCookingSessionCollection } from '@/server/models/cooking-session.model';
import {
  consolidateIngredients,
  extractIngredientLines,
  type RecipeIngredients,
} from '@/lib/ingredients';

// GET /api/cooking-session/ingredients
// Consolidated shopping list across every recipe in the user's cooking session.
export async function GET() {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;
    const userId = new ObjectId(gate.user.id);

    // Consolidation is a Claude call — guard against denial-of-wallet.
    if (!rateLimit(`cooking-ingredients:${gate.user.id}`, 20, 60 * 1000).allowed) {
      return fail(429, 'Too many requests. Please slow down.');
    }

    // Pull the session recipes with just the fields we need to build the list.
    const cookingSessionCollection = await getCookingSessionCollection();
    const rows = await cookingSessionCollection
      .aggregate<{ title: string; content: string }>([
        { $match: { userId } },
        { $sort: { startedAt: -1 } },
        {
          $lookup: {
            from: 'recipes',
            localField: 'recipeId',
            foreignField: '_id',
            as: 'recipe',
          },
        },
        { $unwind: '$recipe' },
        {
          $project: {
            _id: 0,
            title: '$recipe.title',
            content: '$recipe.content',
          },
        },
      ])
      .toArray();

    const recipes: RecipeIngredients[] = rows.map((r) => ({
      title: r.title,
      ingredients: extractIngredientLines(r.content ?? ''),
    }));

    const recipeCount = recipes.filter((r) => r.ingredients.length > 0).length;
    const ingredients = await consolidateIngredients(recipes);

    return ok({ ingredients, recipeCount });
  } catch (error) {
    console.error('Cooking ingredients consolidation error:', error);
    return fail(500, 'Failed to build the ingredient list');
  }
}
