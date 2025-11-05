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
