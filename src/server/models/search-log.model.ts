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