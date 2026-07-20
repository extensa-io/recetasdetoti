import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';

export interface ICookingSession {
  _id?: ObjectId;
  userId: ObjectId;
  recipeId: ObjectId;
  startedAt: Date;
  updatedAt?: Date;
}

export async function getCookingSessionCollection() {
  const db = await getDb();
  return db.collection<ICookingSession>('cooking_sessions');
}
