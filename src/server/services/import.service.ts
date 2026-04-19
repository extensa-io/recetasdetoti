import { RecipeService } from './recipe.service';
import { EmbeddingService } from './embedding.service';
import { IRecipe } from '@/server/models/recipe.model';
import { generateSlug } from '@/lib/slug';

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
   * Import recipes from an array of markdown data
   * @param recipes - Array of recipe markdown data with title and content
   * @returns Import results with counts and errors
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

        // Parse metadata from content
        const metadata = this.parseRecipeMetadata(content, title);

        // Generate embeddings for recipe content
        console.log(`Generating embeddings for: ${title}`);
        let embedding: IRecipe['embedding'] | undefined;
        let searchText: string | undefined;

        try {
          const embeddingResult = await this.embeddingService.generateRecipeEmbedding(content);

          // Create embedding subdocument with metadata
          embedding = {
            vector: embeddingResult.embedding,
            model: this.embeddingService.getModel(),
            createdAt: new Date()
          };

          // Create search text by combining title and content
          searchText = this.generateSearchText(title, content);

          console.log(`✓ Generated embeddings (${embeddingResult.tokens} tokens) using ${embedding.model}`);
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          console.warn(`⚠️ Failed to generate embeddings for ${title}:`, errorMsg);
        }

        // Create recipe
        const now = new Date();
        const recipeData: Partial<IRecipe> = {
          title,
          slug: generateSlug(title),
          content,
          embedding,
          searchText,
          ...metadata,
          source: 'markdown_import',
          rating: 0,
          reviewCount: 0,
          createdAt: now,
          updatedAt: now
        };

        await this.recipeService.createRecipe(recipeData);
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

  private generateSearchText(title: string, content: string): string {
    // Extract text from markdown content (remove markdown syntax)
    const cleanContent = content
      .replace(/#{1,6}\s+/g, '') // Remove headers
      .replace(/\*{1,2}(.*?)\*{1,2}/g, '$1') // Remove bold/italic
      .replace(/\[(.*?)\]\(.*?\)/g, '$1') // Remove links
      .replace(/`(.*?)`/g, '$1') // Remove code blocks
      .replace(/[-*+]\s+/g, '') // Remove list markers
      .replace(/\d+\.\s+/g, '') // Remove numbered list markers
      .replace(/\n/g, ' ') // Replace newlines with spaces
      .trim();

    return `${title} ${cleanContent}`.toLowerCase();
  }

  private parseRecipeMetadata(content: string, title: string): Partial<IRecipe> {
    const metadata: Partial<IRecipe> = {};

    // Extract cuisine from title or content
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

    // Extract difficulty based on complexity indicators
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

    // Extract category from content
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

    return {
      total,
      imported,
      byCuisine,
      byDifficulty
    };
  }
}
