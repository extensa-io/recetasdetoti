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
  };
  sessionId?: string;
  responseTime?: number;
  /** Whether `$rerank` ran. False means scores are raw fusion scores. */
  reranked?: boolean;
  /** How many results cleared STRONG_MATCH_THRESHOLD. Zero means no confident answer. */
  strongCount?: number;
  /**
   * What was actually shown, in order. Retained so a click can be scored against
   * the ranking it came from — this is what turns logs into relevance labels and
   * replaces hand-written `expected` lists in the eval harness.
   */
  results?: Array<{
    recipeId: ObjectId;
    slug: string;
    position: number;
    score?: number;
    strong: boolean;
  }>;
  createdAt?: Date;
  updatedAt?: Date;
}

export async function getSearchLogCollection() {
  const db = await getDb();
  return db.collection<ISearchLog>('searchlogs');
}

/**
 * Record a search. Never throws: analytics must not be able to fail a search.
 * Returns the log id so the client can attribute a subsequent click, or null if
 * logging failed.
 */
export async function logSearch(entry: ISearchLog): Promise<ObjectId | null> {
  try {
    const collection = await getSearchLogCollection();
    const now = new Date();
    const result = await collection.insertOne({ ...entry, createdAt: now, updatedAt: now });
    return result.insertedId;
  } catch (error) {
    console.error('Failed to log search:', error);
    return null;
  }
}

/**
 * Attach a clicked result to a previously logged search.
 *
 * Clicks are the only unbiased relevance signal available here: which result a
 * real person chose, at which position, for a real query.
 */
export async function recordSearchClick(
  searchId: ObjectId,
  click: { recipeId: ObjectId; position: number },
  userId?: ObjectId
): Promise<boolean> {
  try {
    const collection = await getSearchLogCollection();
    const result = await collection.updateOne(
      // Scope by userId so one user cannot append clicks to another's search log.
      { _id: searchId, ...(userId ? { userId } : {}) },
      {
        $push: { clickedResults: { ...click, clickedAt: new Date() } },
        $set: { updatedAt: new Date() },
      }
    );
    return result.matchedCount > 0;
  } catch (error) {
    console.error('Failed to record search click:', error);
    return false;
  }
}