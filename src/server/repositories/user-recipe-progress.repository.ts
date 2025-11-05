import { Collection, ObjectId } from 'mongodb';
import { BaseRepository } from './base.repository';
import {
  IUserRecipeProgress,
  getUserRecipeProgressCollection,
} from '@/server/models/user-recipe-progress.model';

export class UserRecipeProgressRepository extends BaseRepository<IUserRecipeProgress> {
  protected async getCollection(): Promise<Collection<IUserRecipeProgress>> {
    return getUserRecipeProgressCollection();
  }

  /**
   * Find progress for a specific user and recipe
   */
  async findByUserAndRecipe(
    userId: string | ObjectId,
    recipeId: string | ObjectId
  ): Promise<IUserRecipeProgress | null> {
    const collection = await this.getCollection();
    const userObjectId = typeof userId === 'string' ? new ObjectId(userId) : userId;
    const recipeObjectId = typeof recipeId === 'string' ? new ObjectId(recipeId) : recipeId;

    return collection.findOne({
      userId: userObjectId,
      recipeId: recipeObjectId,
    });
  }

  /**
   * Upsert (update or insert) progress for a user and recipe
   */
  async upsertProgress(
    userId: string | ObjectId,
    recipeId: string | ObjectId,
    checkedIngredients: number[],
    checkedSteps: number[]
  ): Promise<IUserRecipeProgress> {
    const collection = await this.getCollection();
    const userObjectId = typeof userId === 'string' ? new ObjectId(userId) : userId;
    const recipeObjectId = typeof recipeId === 'string' ? new ObjectId(recipeId) : recipeId;

    const now = new Date();

    const result = await collection.findOneAndUpdate(
      { userId: userObjectId, recipeId: recipeObjectId },
      {
        $set: {
          checkedIngredients,
          checkedSteps,
          updatedAt: now,
        },
        $setOnInsert: {
          userId: userObjectId,
          recipeId: recipeObjectId,
          createdAt: now,
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    if (!result) {
      throw new Error('Failed to upsert user recipe progress');
    }

    return result;
  }

  /**
   * Get all progress records for a user
   */
  async findByUser(userId: string | ObjectId): Promise<IUserRecipeProgress[]> {
    const collection = await this.getCollection();
    const userObjectId = typeof userId === 'string' ? new ObjectId(userId) : userId;

    return collection
      .find({ userId: userObjectId })
      .sort({ updatedAt: -1 })
      .toArray();
  }

  /**
   * Delete progress for a specific user and recipe
   */
  async deleteByUserAndRecipe(
    userId: string | ObjectId,
    recipeId: string | ObjectId
  ): Promise<boolean> {
    const collection = await this.getCollection();
    const userObjectId = typeof userId === 'string' ? new ObjectId(userId) : userId;
    const recipeObjectId = typeof recipeId === 'string' ? new ObjectId(recipeId) : recipeId;

    const result = await collection.deleteOne({
      userId: userObjectId,
      recipeId: recipeObjectId,
    });

    return result.deletedCount === 1;
  }
}
