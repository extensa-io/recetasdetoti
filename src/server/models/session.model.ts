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

export async function ensureSessionIndexes() {
  const collection = await getSessionCollection();

  await collection.createIndex(
    { sessionToken: 1 },
    { name: 'session_token_index', unique: true }
  );

  await collection.createIndex(
    { userId: 1 },
    { name: 'user_id_index' }
  );

  await collection.createIndex(
    { expires: 1 },
    { name: 'expires_index' }
  );

  console.log('Session indexes ensured');
}