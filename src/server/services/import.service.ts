import { RecipeService } from './recipe.service';
import { EmbeddingService } from './embedding.service';
import { IRecipe } from '@/server/models/recipe.model';
import fs from 'fs';
import path from 'path';

export class ImportService {
  private recipeService: RecipeService;
  private embeddingService: EmbeddingService;

  constructor() {
    this.recipeService = new RecipeService();
    this.embeddingService = new EmbeddingService();
  }

  async importMarkdownRecipes(markdownDir: string = 'assets/md'): Promise<{
    imported: number;
    skipped: number;
    errors: Array<{ file: string; error: string }>;
  }> {
    const results = {
      imported: 0,
      skipped: 0,
      errors: [] as Array<{ file: string; error: string }>
    };

    try {
      const mdDir = path.join(process.cwd(), markdownDir);
      
      if (!fs.existsSync(mdDir)) {
        throw new Error(`Directory ${mdDir} does not exist`);
      }

      const files = fs.readdirSync(mdDir).filter(file => file.endsWith('.md'));
      
      console.log(`Found ${files.length} markdown files to import`);

      for (const file of files) {
        try {
          const filePath = path.join(mdDir, file);
          const content = fs.readFileSync(filePath, 'utf8');
          
          // Extract title from filename
          const title = file.replace('.md', '').replace(/_/g, ' ');
          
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
          let embeddings: number[] | undefined;
          let searchText: string | undefined;

          try {
            const embeddingResult = await this.embeddingService.generateRecipeEmbedding(content);
            embeddings = embeddingResult.embedding;

            // Create search text by combining title and content
            searchText = `${title} ${content}`.replace(/[#*\n]/g, ' ').replace(/\s+/g, ' ').trim();

            console.log(`✓ Generated embeddings (${embeddingResult.tokens} tokens)`);
          } catch (error) {
            const errorMsg = error instanceof Error ? error.message : String(error);
            console.warn(`⚠️ Failed to generate embeddings for ${title}:`, errorMsg);
          }

          // Create recipe
          const recipe: Partial<IRecipe> = {
            title,
            content,
            embeddings,
            searchText,
            ...metadata,
            source: 'markdown_import'
          };

          await this.recipeService.createRecipe(recipe);
          console.log(`✓ Imported: ${title}`);
          results.imported++;

        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : 'Unknown error';
          console.error(`✗ Error importing ${file}:`, errorMsg);
          results.errors.push({ file, error: errorMsg });
        }
      }

    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      console.error('Import process error:', errorMsg);
      results.errors.push({ file: 'PROCESS', error: errorMsg });
    }

    return results;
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

    // Extract tags from content
    const tags: string[] = [];
    
    // Recipe type tags
    const typePatterns = {
      'soup': /soup|broth|bisque|gazpacho|stew/i,
      'salad': /salad|slaw/i,
      'dessert': /cake|cookie|pie|dessert|sweet|chocolate|vanilla/i,
      'bread': /bread|loaf|baguette|focaccia|naan/i,
      'meat': /beef|pork|lamb|chicken|turkey|meat/i,
      'seafood': /fish|salmon|tuna|shrimp|crab|seafood|mussels|calamares/i,
      'vegetarian': /vegetarian|veggie|vegetable/i,
      'pasta': /pasta|spaghetti|linguine|penne|orzo/i,
      'rice': /rice|risotto|paella|biryani/i,
      'sauce': /sauce|dressing|marinade|dip/i,
      'drink': /drink|cocktail|smoothie|mojito|sangrita/i,
      'appetizer': /appetizer|starter|tapas|dip/i,
      'main course': /main|entree|dinner/i,
      'breakfast': /breakfast|morning|brunch/i,
      'grilled': /grilled|bbq|barbecue|plancha/i,
      'baked': /baked|roasted|oven/i,
      'fried': /fried|crispy|tempura/i,
      'spicy': /spicy|hot|jalapeño|chili|pepper/i,
      'comfort food': /comfort|hearty|warming|cozy/i
    };

    for (const [tag, pattern] of Object.entries(typePatterns)) {
      if (pattern.test(titleAndContent)) {
        tags.push(tag);
      }
    }

    if (tags.length > 0) {
      metadata.tags = tags;
    }

    // Extract category
    if (tags.includes('dessert')) {
      metadata.category = ['dessert'];
    } else if (tags.includes('appetizer')) {
      metadata.category = ['appetizer'];
    } else if (tags.includes('main course') || tags.includes('meat') || tags.includes('seafood')) {
      metadata.category = ['main course'];
    } else if (tags.includes('soup') || tags.includes('salad')) {
      metadata.category = ['soup & salad'];
    } else if (tags.includes('drink')) {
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