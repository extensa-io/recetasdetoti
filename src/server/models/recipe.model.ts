import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';

export interface RecipeEmbedding {
  vector: number[];
  model: string;
  createdAt: Date;
}

export interface IRecipe {
  _id?: ObjectId;
  title: string;
  content: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  cuisine?: string;
  category?: string[];
  tags?: string[];
  imageUrl?: string;
  rating?: number;
  reviewCount?: number;
  embedding?: RecipeEmbedding;
  searchText?: string;
  source?: string;
  createdBy?: ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

export async function getRecipeCollection() {
  const db = await getDb();
  return db.collection<IRecipe>('recipes');
}

// Helper to ensure indexes are created
export async function ensureRecipeIndexes() {
  const collection = await getRecipeCollection();

  // Text search index
  await collection.createIndex(
    { title: 'text', content: 'text', searchText: 'text' },
    { name: 'text_search_index' }
  );

  // Compound index for cuisine and difficulty
  await collection.createIndex(
    { cuisine: 1, difficulty: 1 },
    { name: 'cuisine_difficulty_index' }
  );

  // Tags index
  await collection.createIndex(
    { tags: 1 },
    { name: 'tags_index' }
  );

  // Sort indexes
  await collection.createIndex(
    { createdAt: -1 },
    { name: 'created_at_index' }
  );

  await collection.createIndex(
    { rating: -1 },
    { name: 'rating_index' }
  );

  console.log('Recipe indexes ensured');
}