import { RecipeService } from './recipe.service';
import { EmbeddingService } from './embedding.service';
import { IRecipe } from '@/server/models/recipe.model';
import { generateSlug } from '@/lib/slug';
import { buildSearchText } from '@/lib/search-text';
import { BILINGUAL_LANGUAGES, generateBilingualData, detectLanguageFromContent } from '@/lib/bilingual';
import type { RecipeLanguage } from '@/server/models/recipe.model';

export interface MarkdownRecipe {
  title: string;
  content: string;
  filename: string;
}

export class ImportService {
  private recipeService: RecipeService;
  private embeddingService: EmbeddingService;

  constructor() {
    this.recipeService = new RecipeService();
    this.embeddingService = new EmbeddingService();
  }

  /**
   * Import recipes from an array of markdown data.
   * For Italian, French, and Portuguese recipes, generates bilingual data automatically.
   */
  async importMarkdownRecipes(recipes: MarkdownRecipe[]): Promise<{
    imported: number;
    skipped: number;
    errors: Array<{ file: string; error: string }>;
  }> {
    const results = {
      imported: 0,
      skipped: 0,
      errors: [] as Array<{ file: string; error: string }>
    };

    console.log(`Processing ${recipes.length} recipes...`);

    for (const recipe of recipes) {
      try {
        const { title, content, filename } = recipe;

        // Check if recipe already exists
        const existingRecipe = await this.recipeService.getRecipeByTitle(title);
        if (existingRecipe) {
          console.log(`Skipping ${title} - already exists`);
          results.skipped++;
          continue;
        }

        // Detect language
        const language = detectLanguageFromContent(title, content);
        const isBilingual = BILINGUAL_LANGUAGES.has(language);

        // Parse metadata from content
        const metadata = this.parseRecipeMetadata(content, title);

        // Bilingual data comes first: both the embedding card and searchText
        // consume its original-language ingredient names, so generating it
        // afterwards would leave the foreign terms out of both.
        let bilingualData: IRecipe['bilingualData'] | undefined;
        if (isBilingual) {
          console.log(`Generating bilingual data for ${language} recipe: ${title}`);
          const result = await generateBilingualData(content, language);
          if (result) {
            bilingualData = result;
            console.log(`✓ Bilingual data generated for: ${title}`);
          } else {
            console.warn(`⚠️ Could not generate bilingual data for: ${title}`);
          }
        }

        // NOTE: this importer does not translate. For a non-English recipe it
        // stores the original text as `content`, which violates the documented
        // invariant (content = English, originalContent = original) that the
        // bilingual view relies on. Every recipe with source 'markdown_import'
        // is affected. Fixing it means routing imports through the same
        // translation step as POST /api/recipes.
        console.log(`Generating embeddings for: ${title}`);
        let embedding: IRecipe['embedding'] | undefined;
        let searchText: string | undefined;

        try {
          const embeddingResult = await this.embeddingService.generateRecipeEmbedding({
            title,
            content,
            cuisine: metadata.cuisine,
            difficulty: metadata.difficulty,
            servings: metadata.servings,
            prepTime: metadata.prepTime,
            cookTime: metadata.cookTime,
            ...(isBilingual && { originalContent: content }),
            bilingualData,
          });
          embedding = {
            vector: embeddingResult.embedding,
            model: this.embeddingService.getModel(),
            createdAt: new Date()
          };
          console.log(`✓ Generated embeddings (${embeddingResult.tokens} tokens) using ${embedding.model}`);
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          console.warn(`⚠️ Failed to generate embeddings for ${title}:`, errorMsg);
        }

        searchText = buildSearchText(title, content, {
          ...(isBilingual && { originalContent: content }),
          bilingualData,
        });

        // Build recipe document (slug assigned in insert loop below)
        const now = new Date();
        const recipeBase: Partial<IRecipe> = {
          title,
          content,
          language: language as RecipeLanguage,
          ...(isBilingual && { originalContent: content }),
          ...(bilingualData  && { bilingualData }),
          embedding,
          searchText,
          ...metadata,
          source: 'markdown_import',
          rating: 0,
          reviewCount: 0,
          createdAt: now,
          updatedAt: now
        };

        // Insert with slug — retry with _2, _3, … on duplicate key
        const baseSlug = generateSlug(title);
        let attempt = 1;
        while (true) {
          const slug = attempt === 1 ? baseSlug : `${baseSlug}_${attempt}`;
          try {
            await this.recipeService.createRecipe({ ...recipeBase, slug });
            break;
          } catch (err: any) {
            if (err.code === 11000 && err.keyPattern?.slug) {
              attempt++;
            } else {
              throw err;
            }
          }
        }
        console.log(`✓ Imported: ${title}`);
        results.imported++;

      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        console.error(`✗ Error importing ${recipe.filename}:`, errorMsg);
        results.errors.push({ file: recipe.filename, error: errorMsg });
      }
    }

    return results;
  }

  private parseRecipeMetadata(content: string, title: string): Partial<IRecipe> {
    const metadata: Partial<IRecipe> = {};

    const cuisinePatterns = {
      'italian': /italian|pasta|pizza|risotto|gnocchi|carbonara|bolognese|marinara/i,
      'mexican': /mexican|carnitas|tacos|chile|enchiladas|quesadillas|salsa|chimichurri/i,
      'spanish': /spanish|paella|tapas|gazpacho|callos|hornazo|salmorejo|jamón/i,
      'indian': /indian|curry|masala|naan|tandoori|biryani|dal/i,
      'asian': /asian|chinese|japanese|thai|vietnamese|stir.fry|soy.sauce|ginger/i,
      'greek': /greek|mediterranean|feta|olive|gyros|souvlaki/i,
      'french': /french|bourguignon|ratatouille|croissant|baguette|escargot/i,
      'american': /american|burger|bbq|grits|cornbread|apple.pie/i,
      'irish': /irish|shepherd|stew|colcannon/i,
      'german': /german|bratwurst|sauerkraut|schnitzel/i,
      'middle eastern': /middle.eastern|hummus|falafel|shawarma|tahini/i,
      'latin': /latin|colombian|venezuelan|peruvian|brazilian|feijoada|lechona/i
    };

    const titleAndContent = `${title} ${content}`.toLowerCase();
    for (const [cuisine, pattern] of Object.entries(cuisinePatterns)) {
      if (pattern.test(titleAndContent)) {
        metadata.cuisine = cuisine;
        break;
      }
    }

    const complexityIndicators = {
      easy: /easy|simple|quick|5.minute|10.minute|beginner/i,
      hard: /advanced|complex|difficult|chef|professional|24.hour|overnight|ferment/i,
      medium: /medium|intermediate|moderate/i
    };

    for (const [difficulty, pattern] of Object.entries(complexityIndicators)) {
      if (pattern.test(titleAndContent)) {
        metadata.difficulty = difficulty as 'easy' | 'medium' | 'hard';
        break;
      }
    }

    if (/cake|cookie|pie|dessert|sweet|chocolate|vanilla/i.test(titleAndContent)) {
      metadata.category = ['dessert'];
    } else if (/appetizer|starter|tapas|dip/i.test(titleAndContent)) {
      metadata.category = ['appetizer'];
    } else if (/main|entree|dinner|beef|pork|lamb|chicken|turkey|meat|fish|salmon|tuna|shrimp|crab|seafood|mussels|calamares/i.test(titleAndContent)) {
      metadata.category = ['main course'];
    } else if (/soup|broth|bisque|gazpacho|stew|salad|slaw/i.test(titleAndContent)) {
      metadata.category = ['soup & salad'];
    } else if (/drink|cocktail|smoothie|mojito|sangrita/i.test(titleAndContent)) {
      metadata.category = ['beverage'];
    }

    return metadata;
  }

  async getImportStats(): Promise<any> {
    const recipeService = new RecipeService();

    const [total, imported, byCuisine, byDifficulty] = await Promise.all([
      recipeService.getTotalCount(),
      recipeService.getImportedCount(),
      recipeService.getStatsByCuisine(),
      recipeService.getStatsByDifficulty()
    ]);

    return { total, imported, byCuisine, byDifficulty };
  }
}
