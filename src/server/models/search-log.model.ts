import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';

export interface ISearchLog {
  _id?: ObjectId;
  userId?: ObjectId;
  query: string;
  searchType: 'text' | 'vector' | 'hybrid' | 'ai';
  resultsCount: number;
  clickedResults?: Array<{
    recipeId: ObjectId;
    position: number;
    clickedAt: Date;
  }>;
  filters?: {
    cuisine?: string;
    difficulty?: string;
    maxTime?: number;
    tags?: string[];
  };
  sessionId?: string;
  responseTime?: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export async function getSearchLogCollection() {
  const db = await getDb();
  return db.collection<ISearchLog>('searchlogs');
}

export async function ensureSearchLogIndexes() {
  const collection = await getSearchLogCollection();

  await collection.createIndex(
    { userId: 1 },
    { name: 'user_id_index' }
  );

  await collection.createIndex(
    { query: 1 },
    { name: 'query_index' }
  );

  await collection.createIndex(
    { createdAt: -1 },
    { name: 'created_at_index' }
  );

  await collection.createIndex(
    { query: 1, createdAt: -1 },
    { name: 'query_created_at_index' }
  );

  console.log('SearchLog indexes ensured');
}