import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';

export interface IUser {
  _id?: ObjectId;
  email: string;
  name?: string;
  image?: string;
  emailVerified?: Date;
  authorization?: {
    isApproved: boolean;
    isAdmin: boolean;
    approvedAt?: Date;
    approvedBy?: ObjectId;
  };
  preferences?: {
    cuisine?: string[];
    dietaryRestrictions?: string[];
    allergies?: string[];
    skillLevel?: 'beginner' | 'intermediate' | 'advanced';
    preferredLanguage?: 'en' | 'es';
    servingSize?: number;
  };
  savedRecipes?: ObjectId[];
  favoriteRecipes?: ObjectId[];
  recentlyViewed?: Array<{
    recipeId: ObjectId;
    viewedAt: Date;
  }>;
  mealPlans?: Array<{
    date: Date;
    recipes: ObjectId[];
  }>;
  shoppingLists?: Array<{
    name: string;
    items: string[];
    createdAt: Date;
  }>;
  createdAt?: Date;
  updatedAt?: Date;
}

export async function getUserCollection() {
  const db = await getDb();
  return db.collection<IUser>('users');
}

export async function ensureUserIndexes() {
  const collection = await getUserCollection();

  // Email index (unique)
  await collection.createIndex(
    { email: 1 },
    { name: 'email_index', unique: true }
  );

  // Authorization index
  await collection.createIndex(
    { 'authorization.isApproved': 1 },
    { name: 'authorization_approved_index' }
  );

  console.log('User indexes ensured');
}
