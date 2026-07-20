import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin, isDenied } from '@/lib/api-guard';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { generateBilingualData, BILINGUAL_LANGUAGES, detectLanguageFromContent } from '@/lib/bilingual';
import { Filter } from 'mongodb';
import type { IRecipe } from '@/server/models/recipe.model';

interface RouteContext {
  params: Promise<{ slug: string }>;
}

// POST /api/recipes/[slug]/bilingual - Generate (or regenerate) bilingual data for a recipe
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const gate = await requireAdmin();
    if (isDenied(gate)) return gate.response;

    const { slug } = await context.params;

    const recipesCollection = await getRecipeCollection();
    const recipe = await recipesCollection.findOne({ slug } as Filter<IRecipe>);

    if (!recipe) {
      return NextResponse.json({ success: false, error: 'Recipe not found' }, { status: 404 });
    }

    // Prefer originalContent (the native-language text); fall back to content
    const sourceText = recipe.originalContent ?? recipe.content;

    // Only trust stored language if it's already a known bilingual language (it/fr/pt).
    // If stored as 'en' or 'es', it may have been misdetected — re-derive from content.
    const storedLanguage = recipe.language;
    const language = (storedLanguage && BILINGUAL_LANGUAGES.has(storedLanguage))
      ? storedLanguage
      : detectLanguageFromContent(recipe.title, sourceText);

    if (!BILINGUAL_LANGUAGES.has(language)) {
      return NextResponse.json(
        {
          success: false,
          error: `Bilingual data is only supported for Italian, French, and Portuguese recipes. Detected language: "${language}".`,
        },
        { status: 400 }
      );
    }

    const bilingualData = await generateBilingualData(sourceText, language);
    if (!bilingualData) {
      return NextResponse.json(
        { success: false, error: 'Failed to generate bilingual data. Please try again.' },
        { status: 500 }
      );
    }

    await recipesCollection.updateOne(
      { slug } as Filter<IRecipe>,
      { $set: { bilingualData, language, updatedAt: new Date() } }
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
