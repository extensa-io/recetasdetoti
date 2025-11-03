import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';

export interface IAccount {
  _id?: ObjectId;
  userId: ObjectId;
  type: string;
  provider: string;
  providerAccountId: string;
  refresh_token?: string;
  access_token?: string;
  expires_at?: number;
  token_type?: string;
  scope?: string;
  id_token?: string;
  session_state?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export async function getAccountCollection() {
  const db = await getDb();
  return db.collection<IAccount>('accounts');
}

export async function ensureAccountIndexes() {
  const collection = await getAccountCollection();

  await collection.createIndex(
    { provider: 1, providerAccountId: 1 },
    { name: 'provider_account_index', unique: true }
  );

  await collection.createIndex(
    { userId: 1 },
    { name: 'user_id_index' }
  );

  console.log('Account indexes ensured');
}