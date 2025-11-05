import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';

export interface ISession {
  _id?: ObjectId;
  sessionToken: string;
  userId: ObjectId;
  expires: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

export async function getSessionCollection() {
  const db = await getDb();
  return db.collection<ISession>('sessions');
}