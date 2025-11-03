import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';

export interface IVerificationToken {
  _id?: ObjectId;
  identifier: string;
  token: string;
  expires: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

export async function getVerificationTokenCollection() {
  const db = await getDb();
  return db.collection<IVerificationToken>('verification_tokens');
}

export async function ensureVerificationTokenIndexes() {
  const collection = await getVerificationTokenCollection();

  await collection.createIndex(
    { identifier: 1, token: 1 },
    { name: 'identifier_token_index', unique: true }
  );

  await collection.createIndex(
    { token: 1 },
    { name: 'token_index', unique: true }
  );

  await collection.createIndex(
    { expires: 1 },
    { name: 'expires_index' }
  );

  console.log('VerificationToken indexes ensured');
}
