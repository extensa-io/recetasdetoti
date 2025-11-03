import { getUserCollection, IUser } from '@/server/models/user.model';
import { BaseRepository, PaginationOptions } from './base.repository';
import { Collection, Filter, ObjectId } from 'mongodb';

export class UserRepository extends BaseRepository<IUser> {
  protected async getCollection(): Promise<Collection<IUser>> {
    return getUserCollection();
  }

  async findByEmail(email: string): Promise<IUser | null> {
    const collection = await this.getCollection();
    return collection.findOne({ email: email.toLowerCase() });
  }

  async findOrCreateByEmail(email: string, userData: Partial<IUser>): Promise<IUser> {
    let user = await this.findByEmail(email);

    if (!user) {
      user = await this.create({
        email: email.toLowerCase(),
        ...userData
      } as IUser);
    }

    return user;
  }

  async updateLastLogin(userId: string | ObjectId): Promise<IUser | null> {
    return this.update(userId, {
      lastLoginAt: new Date()
    } as Partial<IUser>);
  }

  async getUserPreferences(userId: string | ObjectId): Promise<IUser['preferences'] | null> {
    const collection = await this.getCollection();
    const objectId = typeof userId === 'string' ? new ObjectId(userId) : userId;
    const user = await collection.findOne(
      { _id: objectId } as Filter<IUser>,
      { projection: { preferences: 1 } }
    );
    return user?.preferences || null;
  }

  async updatePreferences(userId: string | ObjectId, preferences: IUser['preferences']): Promise<IUser | null> {
    return this.update(userId, { preferences } as Partial<IUser>);
  }

  async getUserStats(userId: string | ObjectId): Promise<any> {
    const collection = await this.getCollection();
    const objectId = typeof userId === 'string' ? new ObjectId(userId) : userId;
    const user = await collection.findOne(
      { _id: objectId } as Filter<IUser>,
      {
        projection: {
          savedRecipes: 1,
          favoriteRecipes: 1,
          recentlyViewed: 1,
          mealPlans: 1
        }
      }
    );

    if (!user) return null;

    return {
      savedRecipesCount: user.savedRecipes?.length || 0,
      favoriteRecipesCount: user.favoriteRecipes?.length || 0,
      recentlyViewedCount: user.recentlyViewed?.length || 0,
      mealPlansCount: user.mealPlans?.length || 0
    };
  }

  async getUserActivity(userId: string | ObjectId, days: number = 30): Promise<any> {
    const collection = await this.getCollection();
    const objectId = typeof userId === 'string' ? new ObjectId(userId) : userId;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const user = await collection.findOne(
      { _id: objectId } as Filter<IUser>,
      { projection: { recentlyViewed: 1, mealPlans: 1 } }
    );

    if (!user) return null;

    // Filter recent activity
    const recentViews = (user.recentlyViewed || []).filter(
      view => view.viewedAt >= startDate
    );

    const recentMealPlans = (user.mealPlans || []).filter(
      plan => plan.date >= startDate
    );

    return {
      recentViews: recentViews.length,
      recentMealPlans: recentMealPlans.length,
      period: `${days} days`
    };
  }

  async searchUsers(query: string, limit: number = 10): Promise<IUser[]> {
    return this.find(
      {
        $or: [
          { name: { $regex: query, $options: 'i' } },
          { email: { $regex: query, $options: 'i' } }
        ]
      } as Filter<IUser>,
      {
        projection: { name: 1, email: 1, image: 1 },
        limit
      }
    );
  }

  async getActiveUsers(days: number = 7): Promise<IUser[]> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    return this.find(
      {
        $or: [
          { 'recentlyViewed.viewedAt': { $gte: startDate } },
          { updatedAt: { $gte: startDate } }
        ]
      } as Filter<IUser>,
      {
        projection: { name: 1, email: 1, image: 1, updatedAt: 1 },
        sort: { updatedAt: -1 }
      }
    );
  }

  async getUserDietaryInfo(userId: string | ObjectId): Promise<any> {
    const collection = await this.getCollection();
    const objectId = typeof userId === 'string' ? new ObjectId(userId) : userId;
    const user = await collection.findOne(
      { _id: objectId } as Filter<IUser>,
      {
        projection: {
          'preferences.dietaryRestrictions': 1,
          'preferences.allergies': 1,
          'preferences.cuisine': 1
        }
      }
    );

    return {
      dietaryRestrictions: user?.preferences?.dietaryRestrictions || [],
      allergies: user?.preferences?.allergies || [],
      preferredCuisines: user?.preferences?.cuisine || []
    };
  }

  async getUsersByPreferences(preferences: Partial<IUser['preferences']>): Promise<IUser[]> {
    const filter: Filter<IUser> = {} as Filter<IUser>;

    if (preferences?.cuisine && preferences.cuisine.length > 0) {
      (filter as any)['preferences.cuisine'] = { $in: preferences.cuisine };
    }

    if (preferences?.dietaryRestrictions && preferences.dietaryRestrictions.length > 0) {
      (filter as any)['preferences.dietaryRestrictions'] = { $in: preferences.dietaryRestrictions };
    }

    if (preferences?.skillLevel) {
      (filter as any)['preferences.skillLevel'] = preferences.skillLevel;
    }

    return this.find(filter, {
      projection: { name: 1, email: 1, preferences: 1 },
      limit: 50
    });
  }

  async bulkUpdatePreferences(userIds: (string | ObjectId)[], preferences: Partial<IUser['preferences']>): Promise<any> {
    const collection = await this.getCollection();
    const objectIds = userIds.map(id => typeof id === 'string' ? new ObjectId(id) : id);

    return collection.updateMany(
      { _id: { $in: objectIds } } as Filter<IUser>,
      { $set: { preferences, updatedAt: new Date() } }
    );
  }

  async deleteUserData(userId: string | ObjectId): Promise<boolean> {
    const collection = await this.getCollection();
    const objectId = typeof userId === 'string' ? new ObjectId(userId) : userId;

    // In a real app, you might want to anonymize rather than delete
    // to preserve recipe relationships
    const result = await collection.findOneAndUpdate(
      { _id: objectId } as Filter<IUser>,
      {
        $set: {
          name: 'Deleted User',
          email: `deleted_${objectId.toString()}@deleted.com`,
          image: undefined,
          preferences: {},
          savedRecipes: [],
          favoriteRecipes: [],
          recentlyViewed: [],
          mealPlans: [],
          shoppingLists: [],
          updatedAt: new Date()
        }
      }
    );

    return !!result;
  }
}
