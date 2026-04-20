import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { generateBilingualData, BILINGUAL_LANGUAGES } from '@/lib/bilingual';
import { Filter } from 'mongodb';
import type { IRecipe } from '@/server/models/recipe.model';

interface RouteContext {
  params: Promise<{ slug: string }>;
}

// POST /api/recipes/[slug]/bilingual - Generate (or regenerate) bilingual data for a recipe
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const isAdmin = (session.user as any)?.authorization?.isAdmin === true;
    if (!isAdmin) {
      return NextResponse.json({ success: false, error: 'Admin access required' }, { status: 403 });
    }

    const { slug } = await context.params;

    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne({ slug } as Filter<IRecipe>);

    if (!recipe) {
      return NextResponse.json({ success: false, error: 'Recipe not found' }, { status: 404 });
    }

    const language = recipe.language;
    if (!language || !BILINGUAL_LANGUAGES.has(language)) {
      return NextResponse.json(
        {
          success: false,
          error: `Bilingual data is only supported for Italian, French, and Portuguese recipes. This recipe's language is "${language ?? 'unknown'}".`,
        },
        { status: 400 }
      );
    }

    // Prefer originalContent (the native-language text); fall back to content
    const sourceText = recipe.originalContent ?? recipe.content;

    const bilingualData = await generateBilingualData(sourceText, language);
    if (!bilingualData) {
      return NextResponse.json(
        { success: false, error: 'Failed to generate bilingual data. Please try again.' },
        { status: 500 }
      );
    }

    await recipesCollection.updateOne(
      { slug } as Filter<IRecipe>,
      { $set: { bilingualData, updatedAt: new Date() } }
    );

    return NextResponse.json({ success: true, data: { bilingualData } });
  } catch (error) {
    console.error('Bilingual generation error:', error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Failed to generate bilingual data' },
      { status: 500 }
    );
  }
}
