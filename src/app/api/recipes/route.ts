import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { anthropic } from '@/lib/anthropic';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { ObjectId } from 'mongodb';

// GET /api/recipes - List all recipes
export async function GET(request: NextRequest) {
  try {
    // Check authentication
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Get recipes collection
    const recipesCollection = await getRecipeCollection();

    // Fetch all recipes alphabetically, exclude embedding vector
    const recipes = await recipesCollection
      .find({})
      .project({
        title: 1,
        slug: 1,
        _id: 1,
        difficulty: 1,
        cuisine: 1,
        'embedding.model': 1,
        'embedding.createdAt': 1
      })
      .sort({ title: 1 })
      .toArray();

    return NextResponse.json({
      success: true,
      data: recipes,
    });
  } catch (error) {
    console.error('Recipe list fetch error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// Helper function to generate embeddings
async function generateEmbeddings(text: string): Promise<number[]> {
  const voyageApiKey = process.env.VOYAGE_API_KEY;
  if (!voyageApiKey) {
    throw new Error('VOYAGE_API_KEY not configured');
  }

  const response = await fetch('https://api.voyageai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${voyageApiKey}`,
    },
    body: JSON.stringify({
      input: text,
      model: 'voyage-large-2',
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Voyage AI API error: ${error}`);
  }

  const data = await response.json();
  return data.data[0].embedding;
}

// Helper function to create slug from title
function createSlug(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove accents
    .replace(/[^a-z0-9\s-]/g, '') // Remove special chars
    .replace(/\s+/g, '_') // Replace spaces with underscores
    .replace(/_+/g, '_') // Remove duplicate underscores
    .replace(/^_|_$/g, ''); // Remove leading/trailing underscores
}

const RECIPE_TEMPLATE = `
You are a recipe formatting assistant. Convert the provided recipe text into a well-structured markdown format.

IMPORTANT RULES:
- DO NOT add any descriptions, introductions, or text that is not in the original recipe
- DO NOT add extra blank lines between sections or list items
- Use EXACTLY the format shown below with single line spacing
- Only format what is already present in the original text
- Include the title as the first heading
- Use section titles in the SAME LANGUAGE as the recipe

## Required Structure:

1. Start with the title as "# Title" (first line of original text)
2. Use language-appropriate section headers:
   - English: "## Ingredients" and "## Preparation Steps" and "## Notes"
   - Spanish: "## Ingredientes" and "## Pasos de Preparación" and "## Notas"
   - Portuguese: "## Ingredientes" and "## Modo de Preparo" and "## Notas"
3. List each ingredient on its own line starting with "- "
4. Number each step clearly (1., 2., 3., etc.)
5. If there are notes or timing info, include them in a notes section

## Example Format (English):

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

## Example Format (Spanish):

# Sopa de Pollo

## Ingredientes
- 2 tazas de harina
- 1 cucharadita de sal
- 3 huevos

## Pasos de Preparación
1. Precalentar el horno a 180°C.
2. Mezclar la harina y la sal en un bol.
3. Añadir los huevos y mezclar hasta combinar.

## Notas
- Tiempo de preparación: 15 minutos
- Se puede guardar en el refrigerador hasta 3 días

Convert the following recipe text to this format. USE THE SAME LANGUAGE AS THE RECIPE for section headers. DO NOT add any content that is not in the original:
`;

// POST /api/recipes - Create new recipe (admin only)
export async function POST(request: NextRequest) {
  try {
    // 1. Check authentication
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // 2. Check if user is admin
    const isAdmin = (session.user as any)?.authorization?.isAdmin === true;
    if (!isAdmin) {
      return NextResponse.json(
        { success: false, error: 'Admin access required' },
        { status: 403 }
      );
    }

    // 3. Parse request body
    const body = await request.json();
    const { recipeText } = body;

    if (!recipeText || typeof recipeText !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Recipe text is required' },
        { status: 400 }
      );
    }

    if (recipeText.length < 50) {
      return NextResponse.json(
        { success: false, error: 'Recipe text is too short. Please provide a complete recipe.' },
        { status: 400 }
      );
    }

    // 4. Extract title from first line
    const firstLine = recipeText.split('\n')[0].trim();
    if (!firstLine) {
      return NextResponse.json(
        { success: false, error: 'Recipe must have a title on the first line.' },
        { status: 400 }
      );
    }

    // 5. Use Anthropic AI to validate title, recipe, and detect language
    let validationResponse;
    try {
      // Step 1: Validate title is NOT clearly invalid, validate recipe, and detect language
      validationResponse = await anthropic.messages.create({
        model: 'claude-sonnet-4-5',
        max_tokens: 500,
        messages: [
          {
            role: 'user',
            content: `Analyze this recipe text. The first line is: "${firstLine}"

IMPORTANT: Default to ACCEPTING the title. Only reject if it's CLEARLY one of these:
1. Generic placeholder words: "Recipe", "Untitled", "Dish", "Food" (exact match, case insensitive)
2. Obviously NOT a food/dish/recipe name: "School Bus", "Test Document", "Hello World", "Random Text"

If you're unsure or it could plausibly be a food name (even if unusual), set shouldRejectTitle to FALSE.

Examples:
- "Ostras Casino" -> shouldRejectTitle: false (it's a Spanish dish)
- "Paella" -> shouldRejectTitle: false
- "Chicken Soup" -> shouldRejectTitle: false
- "Motherfucking School Bus" -> shouldRejectTitle: true (clearly not a food)
- "Recipe" -> shouldRejectTitle: true (generic placeholder)
- "Test" -> shouldRejectTitle: true (not a food name)

Also determine:
- Does the text contain a valid recipe with ingredients and preparation steps?
- What language is the text in?

Respond with ONLY a JSON object:
{
  "shouldRejectTitle": true or false,
  "isRecipe": true or false,
  "language": "en" or "es" or "pt" or "other",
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
        {
          success: false,
          error: `AI validation failed: ${error.message || 'Invalid or missing ANTHROPIC_API_KEY'}`,
        },
        { status: 500 }
      );
    }

    const validationText = validationResponse.content[0].type === 'text'
      ? validationResponse.content[0].text
      : '';

    let validation: {
      shouldRejectTitle: boolean;
      isRecipe: boolean;
      language: string;
      reason: string;
    };
    try {
      validation = JSON.parse(validationText);
    } catch {
      // Fallback if response is not valid JSON - default to accepting
      validation = {
        shouldRejectTitle: false,
        isRecipe: validationText.toLowerCase().includes('true'),
        language: 'en',
        reason: 'Unable to parse validation response',
      };
    }

    if (validation.shouldRejectTitle) {
      return NextResponse.json(
        {
          success: false,
          error: `"${firstLine}" is not a valid recipe name. Please provide the name of a food or dish on the first line.`
        },
        { status: 400 }
      );
    }

    if (!validation.isRecipe) {
      return NextResponse.json(
        {
          success: false,
          error: `This doesn't appear to be a recipe. ${validation.reason}`
        },
        { status: 400 }
      );
    }

    // Step 2: Translate if not in supported language
    let processedRecipeText = recipeText;
    if (validation.language !== 'en' && validation.language !== 'es' && validation.language !== 'pt') {
      try {
        const translationResponse = await anthropic.messages.create({
          model: 'claude-sonnet-4-5',
          max_tokens: 4000,
          messages: [
            {
              role: 'user',
              content: `Translate the following recipe to English. Preserve the exact structure, formatting, and all details. Only translate the text, do not add or remove anything.

Recipe to translate:
${recipeText}`,
            },
          ],
        });

        processedRecipeText = translationResponse.content[0].type === 'text'
          ? translationResponse.content[0].text
          : recipeText;
      } catch (error: any) {
        console.error('Anthropic API translation error:', error);
        return NextResponse.json(
          {
            success: false,
            error: `Translation failed: ${error.message || 'Could not translate recipe'}`,
          },
          { status: 500 }
        );
      }
    }

    // Step 3: Convert to structured markdown format
    let formattingResponse;
    try {
      formattingResponse = await anthropic.messages.create({
        model: 'claude-sonnet-4-5',
        max_tokens: 4000,
        messages: [
          {
            role: 'user',
            content: RECIPE_TEMPLATE + '\n\n' + processedRecipeText,
          },
        ],
      });
    } catch (error: any) {
      console.error('Anthropic API formatting error:', error);
      return NextResponse.json(
        {
          success: false,
          error: `AI formatting failed: ${error.message || 'Could not format recipe'}`,
        },
        { status: 500 }
      );
    }

    const formattedContent = formattingResponse.content[0].type === 'text'
      ? formattingResponse.content[0].text
      : '';

    if (!formattedContent) {
      return NextResponse.json(
        {
          success: false,
          error: 'Failed to format recipe content',
        },
        { status: 500 }
      );
    }

    // Step 4: Extract metadata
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
  "tags": ["tag1", "tag2", "tag3"],
  "servings": "number or range (e.g., '4' or '4-6')",
  "prepTime": "preparation time (e.g., '15 minutes')",
  "cookTime": "cooking time (e.g., '30 minutes')"
}

IMPORTANT Guidelines:
- difficulty: base on complexity and number of steps (easy/medium/hard)
- cuisine: identify the SPECIFIC cuisine type. Be specific (e.g., "Spanish", "Brazilian", not "Latin American")
- tags: ALWAYS provide 3-6 relevant descriptive tags based on the recipe characteristics:
  * Dietary: "vegetarian", "vegan", "gluten-free", "dairy-free"
  * Meal type: "appetizer", "main course", "dessert", "side dish", "breakfast"
  * Characteristics: "quick", "comfort food", "spicy", "healthy", "seafood", "baked"
  * Occasion: "party", "weeknight", "holiday"
- servings, prepTime, cookTime: extract from recipe if present
- NEVER use "Unknown" or "unknown" as a value
- Use null for any field you genuinely cannot determine from the recipe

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
        {
          success: false,
          error: `AI metadata extraction failed: ${error.message || 'Could not extract metadata'}`,
        },
        { status: 500 }
      );
    }

    const metadataText = metadataResponse.content[0].type === 'text'
      ? metadataResponse.content[0].text
      : '';

    let metadata: any;
    try {
      metadata = JSON.parse(metadataText);
    } catch {
      // Fallback metadata if parsing fails - use null for unknowns
      metadata = {
        difficulty: null,
        cuisine: null,
        tags: [],
        servings: null,
        prepTime: null,
        cookTime: null,
      };
    }

    // Use title from first line
    metadata.title = firstLine;

    // Clean up metadata - remove "Unknown" values, set to null instead
    if (metadata.cuisine === 'Unknown' || metadata.cuisine === 'unknown') {
      metadata.cuisine = null;
    }
    if (metadata.difficulty === 'Unknown' || metadata.difficulty === 'unknown') {
      metadata.difficulty = null;
    }
    // Ensure tags is an array and filter out any "Unknown" tags
    if (!Array.isArray(metadata.tags)) {
      metadata.tags = [];
    }
    metadata.tags = metadata.tags.filter((tag: string) =>
      tag && tag.toLowerCase() !== 'unknown'
    );

    // 5. Generate embeddings
    const embeddingText = `${metadata.title}\n${formattedContent}`;
    const embedding = await generateEmbeddings(embeddingText);

    // 6. Create slug
    const slug = createSlug(metadata.title);

    // 7. Check if slug already exists
    const recipesCollection = await getRecipeCollection();
    const existingRecipe = await recipesCollection.findOne({ slug });

    let finalSlug = slug;
    if (existingRecipe) {
      // Add timestamp to make slug unique
      finalSlug = `${slug}_${Date.now()}`;
    }

    // 8. Prepare recipe document
    const recipeDoc = {
      title: metadata.title,
      slug: finalSlug,
      content: formattedContent,
      difficulty: metadata.difficulty || null,
      cuisine: metadata.cuisine || null,
      tags: Array.isArray(metadata.tags) ? metadata.tags : [],
      servings: metadata.servings || null,
      prepTime: metadata.prepTime || null,
      cookTime: metadata.cookTime || null,
      embedding: {
        vector: embedding,
        model: 'voyage-large-2',
        createdAt: new Date(),
      },
      createdBy: new ObjectId((session.user as any).id),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // 9. Insert into database
    const result = await recipesCollection.insertOne(recipeDoc);

    if (!result.insertedId) {
      throw new Error('Failed to insert recipe into database');
    }

    // 10. Return success with slug
    return NextResponse.json({
      success: true,
      data: {
        id: result.insertedId.toString(),
        slug: finalSlug,
        title: metadata.title,
      },
    });
  } catch (error) {
    console.error('Error creating recipe:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create recipe',
      },
      { status: 500 }
    );
  }
}
