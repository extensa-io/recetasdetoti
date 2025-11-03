import { User, IUser } from '@/server/models/user.model';
import { BaseRepository } from './base.repository';

export class UserRepository extends BaseRepository<IUser> {
  constructor() {
    super(User);
  }

  async findByEmail(email: string): Promise<IUser | null> {
    return this.model.findOne({ email: email.toLowerCase() }).exec();
  }

  async findOrCreateByEmail(email: string, userData: Partial<IUser>): Promise<IUser> {
    let user = await this.findByEmail(email);
    
    if (!user) {
      user = await this.create({
        email: email.toLowerCase(),
        ...userData
      });
    }

    return user;
  }

  async updateLastLogin(userId: string): Promise<IUser | null> {
    return this.update(userId, {
      lastLoginAt: new Date()
    } as any);
  }

  async getUserPreferences(userId: string): Promise<IUser['preferences'] | null> {
    const user = await this.model.findById(userId).select('preferences').exec();
    return user?.preferences || null;
  }

  async updatePreferences(userId: string, preferences: IUser['preferences']): Promise<IUser | null> {
    return this.update(userId, { preferences });
  }

  async getUserStats(userId: string): Promise<any> {
    const user = await this.model.findById(userId)
      .select('savedRecipes favoriteRecipes recentlyViewed mealPlans')
      .exec();

    if (!user) return null;

    return {
      savedRecipesCount: user.savedRecipes?.length || 0,
      favoriteRecipesCount: user.favoriteRecipes?.length || 0,
      recentlyViewedCount: user.recentlyViewed?.length || 0,
      mealPlansCount: user.mealPlans?.length || 0
    };
  }

  async getUserActivity(userId: string, days: number = 30): Promise<any> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const user = await this.model.findById(userId)
      .select('recentlyViewed mealPlans')
      .exec();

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
      },
      {
        select: 'name email image',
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
      },
      {
        select: 'name email image updatedAt',
        sort: { updatedAt: -1 }
      }
    );
  }

  async getUserDietaryInfo(userId: string): Promise<any> {
    const user = await this.model.findById(userId)
      .select('preferences.dietaryRestrictions preferences.allergies preferences.cuisine')
      .exec();

    return {
      dietaryRestrictions: user?.preferences?.dietaryRestrictions || [],
      allergies: user?.preferences?.allergies || [],
      preferredCuisines: user?.preferences?.cuisine || []
    };
  }

  async getUsersByPreferences(preferences: Partial<IUser['preferences']>): Promise<IUser[]> {
    const filter: any = {};

    if (preferences?.cuisine && preferences.cuisine.length > 0) {
      filter['preferences.cuisine'] = { $in: preferences.cuisine };
    }

    if (preferences?.dietaryRestrictions && preferences.dietaryRestrictions.length > 0) {
      filter['preferences.dietaryRestrictions'] = { $in: preferences.dietaryRestrictions };
    }

    if (preferences?.skillLevel) {
      filter['preferences.skillLevel'] = preferences.skillLevel;
    }

    return this.find(filter, {
      select: 'name email preferences',
      limit: 50
    });
  }

  async bulkUpdatePreferences(userIds: string[], preferences: Partial<IUser['preferences']>): Promise<any> {
    return this.model.updateMany(
      { _id: { $in: userIds } },
      { $set: { preferences } }
    ).exec();
  }

  async deleteUserData(userId: string): Promise<boolean> {
    // In a real app, you might want to anonymize rather than delete
    // to preserve recipe relationships
    const result = await this.model.findByIdAndUpdate(userId, {
      name: 'Deleted User',
      email: `deleted_${userId}@deleted.com`,
      image: null,
      preferences: {},
      savedRecipes: [],
      favoriteRecipes: [],
      recentlyViewed: [],
      mealPlans: [],
      shoppingLists: []
    }).exec();

    return !!result;
  }
}