import { NextRequest, NextResponse } from 'next/server';
import { requireApproved, requireAdmin, isDenied } from '@/lib/api-guard';
import { rateLimit } from '@/lib/rate-limit';
import { anthropic } from '@/lib/anthropic';
import { getRecipeCollection, listRecipes } from '@/server/models/recipe.model';
import type { BilingualData, RecipeLanguage } from '@/server/models/recipe.model';
import {
  generateBilingualData,
  BILINGUAL_LANGUAGES,
  translateRecipeToEnglish,
  reconcileDetectedLanguage,
} from '@/lib/bilingual';
import { parseModelJson } from '@/lib/model-json';
import { generateSlug, MAX_SLUG_ATTEMPTS } from '@/lib/slug';
import { buildSearchText } from '@/lib/search-text';
import { EmbeddingService } from '@/server/services/embedding.service';
import { ObjectId } from 'mongodb';

// GET /api/recipes - List all recipes
export async function GET(request: NextRequest) {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;

    const recipes = await listRecipes();

    return NextResponse.json({ success: true, data: recipes });
  } catch (error) {
    console.error('Recipe list fetch error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

// ── helpers ────────────────────────────────────────────────────────────────────

const SMALL_WORDS = new Set(['a','an','the','and','but','or','for','nor','on','at','to','by','in','of','up','as','is','it','its']);

/**
 * Pasted recipes are often already markdown, so the first line arrives as
 * "# Title" (or "**Title**"). The title is stored in its own field, never with
 * markup, so strip the heading syntax before title-casing it.
 */
function stripHeadingMarkers(line: string): string {
  return line
    .trim()
    .replace(/^#{1,6}\s*/, '')
    .replace(/^\*\*(.*)\*\*$/, '$1')
    .replace(/^\*(.*)\*$/, '$1')
    .replace(/^_(.*)_$/, '$1')
    .trim();
}

function toTitleCase(str: string): string {
  return str
    .toLowerCase()
    .split(' ')
    .map((word, i) => (i === 0 || !SMALL_WORDS.has(word)) ? word.charAt(0).toUpperCase() + word.slice(1) : word)
    .join(' ');
}


const RECIPE_TEMPLATE = `
You are a recipe formatting assistant. Your ONLY job is to restructure the layout of the provided recipe text into markdown — you must NOT rewrite, paraphrase, summarise, or alter the wording in any way.

CRITICAL RULES:
- COPY every ingredient and every step WORD FOR WORD from the input. Do not change a single word.
- DO NOT merge, split, reorder, or drop any ingredient or step.
- DO NOT add descriptions, introductions, tips, or any text that is not in the original.
- DO NOT add extra blank lines between sections or list items.
- Use English section headers regardless of the recipe language (this is always the English-header version).
- Include the title as the first heading.

## Required Structure:

1. Start with the title as "# Title"
2. Use English section headers: "## Ingredients" and "## Preparation Steps" and "## Notes"
3. List each ingredient on its own line starting with "- "
4. Number each step clearly (1., 2., 3., etc.)
5. If there are notes or timing info, include them in a notes section

## Sub-groups:

Only if the ORIGINAL text already groups ingredients or steps by component (e.g. "For the sauce", "For the dough"), keep those groups as "### " sub-headings nested under the "## " section header. Never invent, rename, merge, or drop a group, and never promote a sub-group to a "## " header — every sub-group must stay at "### " inside its section. If the original has no groups, use no sub-headings.

## Example Format:

# Chicken Soup

## Ingredients
- 2 cups flour
- 1 tsp salt
- 3 eggs

## Preparation Steps
1. Preheat the oven to 350°F.
2. Mix flour and salt in a bowl.
3. Add eggs and mix until combined.

## Notes
- Prep time: 15 minutes
- Can be stored in refrigerator for up to 3 days

## Example Format With Sub-groups (use ONLY when the original is grouped):

# Fried Fish with Mojo

## Ingredients

### For the fish
- 2 whole red snappers
- 1 cup all-purpose flour

### For the mojo
- 1 ripe avocado, diced
- Juice of 1 lime

## Preparation Steps

### Fry the fish
1. Pat the fish dry and dredge in flour.
2. Fry 5 to 7 minutes per side.

### Make the mojo
1. Combine the avocado and lime juice.

Convert the following recipe text to this format. Use English for ALL section headers. Copy every ingredient and every step VERBATIM — do not change a single word of the actual recipe content:
`;

// POST /api/recipes - Create new recipe (admin only)
export async function POST(request: NextRequest) {
  try {
    // 1. Auth
    const gate = await requireAdmin();
    if (isDenied(gate)) return gate.response;
    const { user } = gate;

    // Rate limit: recipe creation runs 4-5 Claude calls + a Voyage call.
    if (!rateLimit(`recipe-create:${user.id}`, 30, 60 * 60 * 1000).allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many recipe imports. Please try again later.' },
        { status: 429 }
      );
    }

    // 2. Parse body
    const body = await request.json();
    const { recipeText } = body;

    if (!recipeText || typeof recipeText !== 'string') {
      return NextResponse.json({ success: false, error: 'Recipe text is required' }, { status: 400 });
    }
    if (recipeText.length < 50) {
      return NextResponse.json(
        { success: false, error: 'Recipe text is too short. Please provide a complete recipe.' },
        { status: 400 }
      );
    }

    const rawFirstLine = stripHeadingMarkers(recipeText.split('\n')[0]);
    const firstLine = toTitleCase(rawFirstLine);
    if (!firstLine) {
      return NextResponse.json(
        { success: false, error: 'Recipe must have a title on the first line.' },
        { status: 400 }
      );
    }

    // 3. Validate + detect language
    let validationResponse;
    try {
      validationResponse = await anthropic.messages.create({
        model: 'claude-sonnet-4-5',
        max_tokens: 500,
        messages: [
          {
            role: 'user',
            content: `Analyze this recipe text. The first line is: "${firstLine}"

IMPORTANT: Default to ACCEPTING the title. Only reject if it's CLEARLY one of these:
1. Generic placeholder words: "Recipe", "Untitled", "Dish", "Food" (exact match, case insensitive)
2. Obviously NOT a food/dish/recipe name: "School Bus", "Test Document", "Hello World"

If you're unsure or it could plausibly be a food name (even if unusual), set shouldRejectTitle to FALSE.

Also determine:
- Does the text contain a valid recipe with ingredients and preparation steps?
- What is the PRIMARY original language of the recipe? Look at the ingredient names and cooking instructions — ignore any English translations that may appear alongside. Be specific: Italian → "it", French → "fr", Portuguese → "pt", Spanish → "es", English → "en", anything else → "other". If the text contains BOTH Italian/French/Portuguese AND English side by side, report the non-English language (e.g. "it" not "en").

Respond with ONLY a JSON object:
{
  "shouldRejectTitle": true or false,
  "isRecipe": true or false,
  "language": "en" or "es" or "it" or "fr" or "pt" or "other",
  "reason": "brief explanation"
}

Text to analyze:
${recipeText}`,
          },
        ],
      });
    } catch (error: any) {
      console.error('Anthropic API validation error:', error);
      return NextResponse.json(
        { success: false, error: `AI validation failed: ${error.message || 'Invalid or missing ANTHROPIC_API_KEY'}` },
        { status: 500 }
      );
    }

    const validationText = validationResponse.content[0].type === 'text'
      ? validationResponse.content[0].text : '';

    // Fails closed. The old code fell back to `{ isRecipe: true, language: 'en' }`
    // on a parse error, which meant an unreadable answer silently declared the
    // recipe English and skipped translation and bilingual generation entirely.
    // That is how a wholly Spanish recipe came to be stored with Spanish text in
    // `content` (see arroz_con_camarones_estilo_colombiano). Pasted markdown made
    // it likely, because it encourages Claude to fence its JSON reply.
    const validation = parseModelJson<{
      shouldRejectTitle: boolean;
      isRecipe: boolean;
      language: string;
      reason: string;
    }>(validationText);

    if (!validation) {
      console.error('Recipe validation response was not parseable JSON:', validationText.slice(0, 500));
      return NextResponse.json(
        { success: false, error: 'Could not analyse this recipe. Please try again.' },
        { status: 502 }
      );
    }

    if (validation.shouldRejectTitle) {
      return NextResponse.json(
        { success: false, error: `"${firstLine}" is not a valid recipe name. Please provide the name of a food or dish on the first line.` },
        { status: 400 }
      );
    }
    if (!validation.isRecipe) {
      return NextResponse.json(
        { success: false, error: `This doesn't appear to be a recipe. ${validation.reason}` },
        { status: 400 }
      );
    }

    // Cross-check an 'en' verdict against the marker heuristic. A wrong 'en' is
    // the damaging direction: it stores foreign text as English and the defect
    // only shows up later, in a monolingual render and unsearchable foreign
    // terms. Markers can only override 'en', never the reverse.
    const reconciled = reconcileDetectedLanguage(validation.language, recipeText);
    if (reconciled.overridden) {
      console.warn(
        `Language detection said 'en' but markers indicate '${reconciled.language}' for "${firstLine}"; using '${reconciled.language}'.`
      );
    }

    const detectedLanguage = reconciled.language;
    const isBilingualLanguage = BILINGUAL_LANGUAGES.has(detectedLanguage);

    // 4. For bilingual languages (it/fr/pt/es): translate to English + generate
    //    bilingual data in parallel. For English: use as-is. For anything else:
    //    translate to English only, with no bilingual view.
    //
    // Translation goes through translateRecipeToEnglish() so the prompt lives in
    // one place, shared with scripts/repair-recipe-languages.ts.
    let processedRecipeText = recipeText;
    let originalContent: string | undefined;
    let bilingualData: BilingualData | undefined;

    if (isBilingualLanguage) {
      originalContent = recipeText;

      // Run translation and bilingual data generation in parallel
      const [translationResult, bilingualResult] = await Promise.allSettled([
        translateRecipeToEnglish(recipeText),
        generateBilingualData(recipeText, detectedLanguage),
      ]);

      if (translationResult.status === 'fulfilled') {
        processedRecipeText = translationResult.value;
      } else {
        console.error('Translation error:', translationResult.reason);
        return NextResponse.json(
          { success: false, error: `Translation failed: ${translationResult.reason?.message || 'Could not translate recipe'}` },
          { status: 500 }
        );
      }

      if (bilingualResult.status === 'fulfilled' && bilingualResult.value !== null) {
        bilingualData = bilingualResult.value;
      } else {
        const reason = bilingualResult.status === 'rejected' ? bilingualResult.reason : 'returned null';
        console.error('Bilingual data generation failed:', reason);
        return NextResponse.json(
          { success: false, error: 'Could not generate bilingual data for this recipe. Please try importing again.' },
          { status: 500 }
        );
      }

    } else if (detectedLanguage !== 'en') {
      // A language we do not model — translate to English, no bilingual view.
      try {
        processedRecipeText = await translateRecipeToEnglish(recipeText);
      } catch (error: any) {
        console.error('Translation error:', error);
        return NextResponse.json(
          { success: false, error: `Translation failed: ${error.message || 'Could not translate recipe'}` },
          { status: 500 }
        );
      }
    }

    // 5. Format to structured markdown (English version)
    let formattingResponse;
    try {
      formattingResponse = await anthropic.messages.create({
        model: 'claude-sonnet-4-5',
        max_tokens: 4000,
        messages: [{ role: 'user', content: RECIPE_TEMPLATE + '\n\n' + processedRecipeText }],
      });
    } catch (error: any) {
      console.error('Anthropic API formatting error:', error);
      return NextResponse.json(
        { success: false, error: `AI formatting failed: ${error.message || 'Could not format recipe'}` },
        { status: 500 }
      );
    }

    const rawFormatted = formattingResponse.content[0].type === 'text'
      ? formattingResponse.content[0].text : '';
    if (!rawFormatted) {
      return NextResponse.json({ success: false, error: 'Failed to format recipe content' }, { status: 500 });
    }
    // Strip leading # Title line — title is stored in the title field, not in content
    const formattedContent = rawFormatted.replace(/^#\s+[^\n]+\n(\n)?/, '').trim();

    // 6. Extract metadata
    let metadataResponse;
    try {
      metadataResponse = await anthropic.messages.create({
        model: 'claude-sonnet-4-5',
        max_tokens: 1000,
        messages: [
          {
            role: 'user',
            content: `Extract metadata from this recipe.

Respond with ONLY a JSON object:
{
  "difficulty": "easy", "medium", or "hard",
  "cuisine": "cuisine type (e.g., Italian, Mexican, Spanish, Brazilian, Asian, American, etc.)",
  "servings": "number or range (e.g., '4' or '4-6')",
  "prepTime": "preparation time (e.g., '15 minutes')",
  "cookTime": "cooking time (e.g., '30 minutes')"
}

Guidelines:
- difficulty: base on complexity and number of steps
- cuisine: be specific (e.g., "Spanish", "Brazilian", not "Latin American"); use "International" when the recipe has no identifiable regional origin
- Use null for any field you genuinely cannot determine
- NEVER use "Unknown" or "unknown" as a value

RECIPE TEXT:
${processedRecipeText}

FORMATTED RECIPE:
${formattedContent}`,
          },
        ],
      });
    } catch (error: any) {
      console.error('Anthropic API metadata extraction error:', error);
      return NextResponse.json(
        { success: false, error: `AI metadata extraction failed: ${error.message || 'Could not extract metadata'}` },
        { status: 500 }
      );
    }

    const metadataText = metadataResponse.content[0].type === 'text' ? metadataResponse.content[0].text : '';
    // Same fenced-JSON hazard as the validation call, but a miss here is benign:
    // the recipe is still stored, just without metadata.
    const metadata: any =
      parseModelJson<Record<string, unknown>>(metadataText) ?? {
        difficulty: null,
        cuisine: null,
        servings: null,
        prepTime: null,
        cookTime: null,
      };

    metadata.title = firstLine;
    if (metadata.cuisine === 'Unknown' || metadata.cuisine === 'unknown') metadata.cuisine = null;
    if (metadata.difficulty === 'Unknown' || metadata.difficulty === 'unknown') metadata.difficulty = null;

    // 7. Generate embeddings + searchText
    const embeddingService = new EmbeddingService();
    const { embedding } = await embeddingService.generateRecipeEmbedding({
      title: metadata.title,
      content: formattedContent,
      cuisine: metadata.cuisine,
      difficulty: metadata.difficulty,
      servings: metadata.servings,
      prepTime: metadata.prepTime,
      cookTime: metadata.cookTime,
      originalContent,
      bilingualData,
    });
    const searchText = buildSearchText(metadata.title, formattedContent, {
      originalContent,
      bilingualData,
    });

    // 8. Build recipe document (slug assigned in insert loop below)
    const recipeDoc: Record<string, any> = {
      title: metadata.title,
      content: formattedContent,
      // A language we model is stored as-is. Anything else was translated to
      // English above, so 'en' is what the stored content now is.
      // ('es' is covered by isBilingualLanguage and no longer a special case.)
      language: (isBilingualLanguage || detectedLanguage === 'en')
        ? detectedLanguage as RecipeLanguage
        : 'en' as RecipeLanguage,
      difficulty: metadata.difficulty || null,
      cuisine: metadata.cuisine || null,
      servings: metadata.servings || null,
      prepTime: metadata.prepTime || null,
      cookTime: metadata.cookTime || null,
      searchText,
      embedding: { vector: embedding, model: embeddingService.getModel(), createdAt: new Date() },
      createdBy: new ObjectId(user.id),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (originalContent) recipeDoc.originalContent = originalContent;
    if (bilingualData)   recipeDoc.bilingualData   = bilingualData;

    // 9. Insert with slug — retry with _2, _3, … on duplicate key
    const recipesCollection = await getRecipeCollection();
    const baseSlug = generateSlug(metadata.title);
    let insertedId: string | null = null;
    let finalSlug = baseSlug;

    // Capped: an unexpected duplicate-key mutation must not spin forever.
    for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS && insertedId === null; attempt++) {
      finalSlug = attempt === 1 ? baseSlug : `${baseSlug}_${attempt}`;
      try {
        const result = await recipesCollection.insertOne({ ...recipeDoc, slug: finalSlug } as any);
        if (!result.insertedId) throw new Error('Failed to insert recipe into database');
        insertedId = result.insertedId.toString();
      } catch (err: any) {
        if (!(err.code === 11000 && err.keyPattern?.slug)) throw err;
      }
    }

    if (insertedId === null) {
      throw new Error(
        `Could not find a free slug for "${baseSlug}" after ${MAX_SLUG_ATTEMPTS} attempts`
      );
    }

    return NextResponse.json({
      success: true,
      data: { id: insertedId, slug: finalSlug, title: metadata.title },
    });
  } catch (error) {
    console.error('Error creating recipe:', error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Failed to create recipe' },
      { status: 500 }
    );
  }
}
