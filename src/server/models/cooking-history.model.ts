import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';

export interface ICookingHistory {
  _id?: ObjectId;
  userId: ObjectId;
  recipeId: ObjectId;
  cookedAt: Date;
  createdAt?: Date;
}

export async function getCookingHistoryCollection() {
  const db = await getDb();
  return db.collection<ICookingHistory>('cooking_history');
}
