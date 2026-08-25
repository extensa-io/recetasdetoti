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

/** Accept either form of id, since route handlers carry the user id as a string. */
function toObjectId(value: string | ObjectId): ObjectId {
  return typeof value === 'string' ? new ObjectId(value) : value;
}

/** Checked ingredient/step indices for one user on one recipe, or null. */
export async function findProgress(
  userId: string | ObjectId,
  recipeId: string | ObjectId
): Promise<IUserRecipeProgress | null> {
  const collection = await getUserRecipeProgressCollection();
  return collection.findOne({
    userId: toObjectId(userId),
    recipeId: toObjectId(recipeId),
  });
}

/**
 * Replace the checked indices for one user on one recipe, creating the record
 * on first write.
 *
 * The arrays are `$set` wholesale rather than merged: the client owns the full
 * checkbox state and sends it on every toggle, so a merge would make unchecking
 * impossible. Unique on `(userId, recipeId)`, so the upsert cannot duplicate.
 */
export async function upsertProgress(
  userId: string | ObjectId,
  recipeId: string | ObjectId,
  checkedIngredients: number[],
  checkedSteps: number[]
): Promise<IUserRecipeProgress> {
  const collection = await getUserRecipeProgressCollection();
  const userObjectId = toObjectId(userId);
  const recipeObjectId = toObjectId(recipeId);
  const now = new Date();

  const result = await collection.findOneAndUpdate(
    { userId: userObjectId, recipeId: recipeObjectId },
    {
      $set: { checkedIngredients, checkedSteps, updatedAt: now },
      $setOnInsert: { userId: userObjectId, recipeId: recipeObjectId, createdAt: now },
    },
    { upsert: true, returnDocument: 'after' }
  );

  if (!result) {
    throw new Error('Failed to upsert user recipe progress');
  }

  return result;
}

/** Clear one user's progress on one recipe. Returns whether a record was removed. */
export async function deleteProgress(
  userId: string | ObjectId,
  recipeId: string | ObjectId
): Promise<boolean> {
  const collection = await getUserRecipeProgressCollection();
  const result = await collection.deleteOne({
    userId: toObjectId(userId),
    recipeId: toObjectId(recipeId),
  });
  return result.deletedCount === 1;
}
