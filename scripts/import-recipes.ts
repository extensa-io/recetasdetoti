#!/usr/bin/env tsx

import { ImportService } from '../src/server/services/import.service';
import connectToDatabase from '../src/server/utils/mongoose';

async function main() {
  console.log('🍳 Starting recipe import from markdown files...\n');

  try {
    // Connect to database
    await connectToDatabase();
    console.log('✅ Connected to MongoDB\n');

    // Import recipes
    const importService = new ImportService();
    const results = await importService.importMarkdownRecipes();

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