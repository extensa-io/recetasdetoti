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
  searchPreferences?: {
    autoSelectTopResult: boolean;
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

/** How many recipes the "Recently opened" band keeps per user. */
export const RECENTLY_VIEWED_LIMIT = 10;

/**
 * Move a recipe to the front of the user's recently-viewed queue, evicting the
 * oldest entry once the queue is full.
 *
 * Written as an update pipeline rather than `$pull` + `$push` because MongoDB
 * refuses both operators on the same path in one update, and doing it in two
 * updates would leave a window where a re-opened recipe is missing from the
 * list. `$filter` handles the dedupe, `$slice` the FIFO eviction.
 */
export async function recordRecipeView(email: string, recipeId: ObjectId): Promise<void> {
  const usersCollection = await getUserCollection();
  await usersCollection.updateOne({ email }, [
    {
      $set: {
        recentlyViewed: {
          $slice: [
            {
              $concatArrays: [
                [{ recipeId, viewedAt: '$$NOW' }],
                {
                  $filter: {
                    input: { $ifNull: ['$recentlyViewed', []] },
                    as: 'entry',
                    cond: { $ne: ['$$entry.recipeId', recipeId] },
                  },
                },
              ],
            },
            RECENTLY_VIEWED_LIMIT,
          ],
        },
        updatedAt: '$$NOW',
      },
    },
  ]);
}

/**
 * The user's recently-viewed recipe ids, most recent first. Returns strings so
 * callers can match them against the serialised ids in the browse list.
 */
export async function getRecentlyViewedIds(email: string): Promise<string[]> {
  const usersCollection = await getUserCollection();
  const user = await usersCollection.findOne(
    { email },
    { projection: { recentlyViewed: 1 } }
  );
  return (user?.recentlyViewed ?? []).map((entry) => entry.recipeId.toString());
}
