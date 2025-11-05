#!/usr/bin/env tsx

// Clear all recipes from database
import { getDb } from '../src/lib/mongodb';

async function clearRecipes() {
  try {
    const db = await getDb();
    const recipesCollection = db.collection('recipes');
    
    const result = await recipesCollection.deleteMany({});
    console.log(`✅ Deleted ${result.deletedCount} recipes`);
    
    process.exit(0);
  } catch (error) {
    console.error('Error clearing recipes:', error);
    process.exit(1);
  }
}

clearRecipes();
