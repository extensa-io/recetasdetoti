/**
 * EXAMPLE: How to use ImportService in an API route for recipe uploads
 *
 * This demonstrates how the refactored ImportService can be used
 * in a Next.js API route to handle user-uploaded recipes.
 */

import { ImportService, MarkdownRecipe } from './import.service';

/**
 * Example API route handler for uploading recipes
 * File: src/app/api/recipes/import/route.ts
 */
export async function exampleApiRouteHandler(request: Request) {
  try {
    // Parse request body (could be JSON or FormData)
    const body = await request.json();

    // Expected format:
    // {
    //   recipes: [
    //     { title: "Recipe Name", content: "# Recipe Content\n...", filename: "recipe.md" },
    //     { title: "Another Recipe", content: "# Another Recipe\n...", filename: "another.md" }
    //   ]
    // }

    const recipes: MarkdownRecipe[] = body.recipes;

    // Validate input
    if (!Array.isArray(recipes) || recipes.length === 0) {
      return Response.json(
        { success: false, error: 'No recipes provided' },
        { status: 400 }
      );
    }

    // Use the ImportService
    const importService = new ImportService();
    const results = await importService.importMarkdownRecipes(recipes);

    // Return results
    return Response.json({
      success: true,
      data: {
        imported: results.imported,
        skipped: results.skipped,
        errors: results.errors
      }
    });

  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    return Response.json(
      { success: false, error: errorMsg },
      { status: 500 }
    );
  }
}

/**
 * Example: Uploading a single recipe from a form
 */
export async function exampleSingleRecipeUpload(
  title: string,
  content: string
) {
  const importService = new ImportService();

  const recipe: MarkdownRecipe = {
    title,
    content,
    filename: `${title.replace(/\s+/g, '_')}.md`
  };

  const results = await importService.importMarkdownRecipes([recipe]);

  return results;
}

/**
 * Example: Bulk import from an external API
 */
export async function exampleBulkImportFromAPI(apiUrl: string) {
  // Fetch recipes from external API
  const response = await fetch(apiUrl);
  const data = await response.json();

  // Transform API data to MarkdownRecipe format
  const recipes: MarkdownRecipe[] = data.recipes.map((item: any) => ({
    title: item.name,
    content: item.markdown_content,
    filename: `${item.id}.md`
  }));

  // Import using the service
  const importService = new ImportService();
  const results = await importService.importMarkdownRecipes(recipes);

  return results;
}