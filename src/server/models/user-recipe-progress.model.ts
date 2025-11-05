import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';

export interface IUserRecipeProgress {
  _id?: ObjectId;
  userId: ObjectId;
  recipeId: ObjectId;
  checkedIngredients: number[];
  checkedSteps: number[];
  createdAt?: Date;
  updatedAt?: Date;
}

export async function getUserRecipeProgressCollection() {
  const db = await getDb();
  return db.collection<IUserRecipeProgress>('user_recipe_progress');
}
