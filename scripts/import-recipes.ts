#!/usr/bin/env tsx

// Environment variables are loaded by tsx --env-file flag in package.json
import { ImportService, MarkdownRecipe } from '../src/server/services/import.service';
import { getDb } from '../src/lib/mongodb';
import { ensureRecipeIndexes } from '../src/server/models/recipe.model';
import fs from 'fs';
import path from 'path';

/**
 * Load markdown recipes from a directory
 * @param markdownDir - Directory containing markdown recipe files
 * @returns Array of recipe markdown data
 */
function loadMarkdownRecipes(markdownDir: string = 'assets/md'): MarkdownRecipe[] {
  const mdDir = path.join(process.cwd(), markdownDir);

  if (!fs.existsSync(mdDir)) {
    throw new Error(`Directory ${mdDir} does not exist`);
  }

  const files = fs.readdirSync(mdDir).filter(file => file.endsWith('.md'));
  console.log(`Found ${files.length} markdown files in ${markdownDir}\n`);

  const recipes: MarkdownRecipe[] = [];

  for (const file of files) {
    try {
      const filePath = path.join(mdDir, file);
      const content = fs.readFileSync(filePath, 'utf8');

      // Extract title from filename (remove .md extension and replace underscores with spaces)
      const title = file.replace('.md', '').replace(/_/g, ' ');

      recipes.push({
        title,
        content,
        filename: file
      });
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      console.error(`Error loading ${file}:`, errorMsg);
    }
  }

  return recipes;
}

async function main() {
  console.log('🍳 Starting recipe import from markdown files...\n');

  // Debug: Check MongoDB URI
  console.log('📍 MongoDB URI:', process.env.MONGODB_URI?.substring(0, 30) + '...');
  console.log('📦 Database:', process.env.MONGODB_DATABASE);
  console.log();

  try {
    // Load markdown recipes from files
    const recipes = loadMarkdownRecipes();

    if (recipes.length === 0) {
      console.log('⚠️  No recipes found to import');
      process.exit(0);
    }

    // Connect to MongoDB
    await getDb();
    console.log('✅ Connected to MongoDB\n');

    // Ensure indexes are created
    await ensureRecipeIndexes();

    // Import recipes
    const importService = new ImportService();
    const results = await importService.importMarkdownRecipes(recipes);

    // Display results
    console.log('\n📊 Import Results:');
    console.log('==================');
    console.log(`✅ Imported: ${results.imported} recipes`);
    console.log(`⏭️  Skipped: ${results.skipped} recipes (already exist)`);
    console.log(`❌ Errors: ${results.errors.length} files`);

    if (results.errors.length > 0) {
      console.log('\n❌ Errors:');
      results.errors.forEach(({ file, error }) => {
        console.log(`   ${file}: ${error}`);
      });
    }

    // Get final stats
    console.log('\n📈 Database Stats:');
    console.log('==================');
    const stats = await importService.getImportStats();
    console.log(`Total recipes: ${stats.total}`);
    console.log(`Imported recipes: ${stats.imported}`);

    if (stats.byCuisine.length > 0) {
      console.log('\nBy Cuisine:');
      stats.byCuisine.forEach((cuisine: any) => {
        console.log(`  ${cuisine._id || 'Unknown'}: ${cuisine.count}`);
      });
    }

    if (stats.byDifficulty.length > 0) {
      console.log('\nBy Difficulty:');
      stats.byDifficulty.forEach((diff: any) => {
        console.log(`  ${diff._id || 'Unknown'}: ${diff.count}`);
      });
    }

    console.log('\n🎉 Import completed successfully!');
    process.exit(0);

  } catch (error) {
    console.error('\n💥 Import failed:', error);
    process.exit(1);
  }
}

// Handle script interruption
process.on('SIGINT', () => {
  console.log('\n⚠️  Import interrupted by user');
  process.exit(1);
});

process.on('SIGTERM', () => {
  console.log('\n⚠️  Import terminated');
  process.exit(1);
});

// Run the script
main().catch((error) => {
  console.error('💥 Unexpected error:', error);
  process.exit(1);
});
