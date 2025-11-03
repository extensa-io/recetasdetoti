import { IUser, getUserCollection } from '@/server/models/user.model';
import { UserRepository } from '@/server/repositories/user.repository';
import { ObjectId } from 'mongodb';

export class UserService {
  private userRepo: UserRepository;

  constructor() {
    this.userRepo = new UserRepository();
  }

  async getUserById(id: string): Promise<IUser | null> {
    return this.userRepo.findById(id);
  }

  async getUserByEmail(email: string): Promise<IUser | null> {
    return this.userRepo.findByEmail(email);
  }

  async createUser(data: Partial<IUser>): Promise<IUser> {
    return this.userRepo.create(data as IUser);
  }

  async updateUser(id: string, data: Partial<IUser>): Promise<IUser | null> {
    return this.userRepo.update(id, data);
  }

  async updatePreferences(
    userId: string,
    preferences: IUser['preferences']
  ): Promise<IUser | null> {
    return this.userRepo.update(userId, { preferences } as Partial<IUser>);
  }

  async addToSavedRecipes(userId: string, recipeId: string): Promise<IUser | null> {
    const user = await this.getUserById(userId);
    if (!user) return null;

    const recipeObjectId = new ObjectId(recipeId);

    // Check if already saved
    if (user.savedRecipes?.some(id => id.toString() === recipeObjectId.toString())) {
      return user;
    }

    return this.userRepo.update(userId, {
      $addToSet: { savedRecipes: recipeObjectId }
    } as any);
  }

  async removeFromSavedRecipes(userId: string, recipeId: string): Promise<IUser | null> {
    return this.userRepo.update(userId, {
      $pull: { savedRecipes: new ObjectId(recipeId) }
    } as any);
  }

  async addToFavorites(userId: string, recipeId: string): Promise<IUser | null> {
    const user = await this.getUserById(userId);
    if (!user) return null;

    const recipeObjectId = new ObjectId(recipeId);

    // Check if already favorited
    if (user.favoriteRecipes?.some(id => id.toString() === recipeObjectId.toString())) {
      return user;
    }

    return this.userRepo.update(userId, {
      $addToSet: { favoriteRecipes: recipeObjectId }
    } as any);
  }

  async removeFromFavorites(userId: string, recipeId: string): Promise<IUser | null> {
    return this.userRepo.update(userId, {
      $pull: { favoriteRecipes: new ObjectId(recipeId) }
    } as any);
  }

  async addToRecentlyViewed(userId: string, recipeId: string): Promise<IUser | null> {
    const user = await this.getUserById(userId);
    if (!user) return null;

    const recipeObjectId = new ObjectId(recipeId);

    // Remove if already exists (to move to end)
    const filtered = (user.recentlyViewed || []).filter(
      item => item.recipeId.toString() !== recipeObjectId.toString()
    );

    // Add to end
    filtered.push({
      recipeId: recipeObjectId,
      viewedAt: new Date()
    });

    // Keep only last 20
    const trimmed = filtered.slice(-20);

    return this.userRepo.update(userId, {
      recentlyViewed: trimmed
    } as Partial<IUser>);
  }

  async getSavedRecipes(userId: string): Promise<ObjectId[]> {
    const user = await this.getUserById(userId);
    return user?.savedRecipes || [];
  }

  async getFavoriteRecipes(userId: string): Promise<ObjectId[]> {
    const user = await this.getUserById(userId);
    return user?.favoriteRecipes || [];
  }

  async getRecentlyViewedRecipes(userId: string, limit: number = 10): Promise<Array<{ recipeId: ObjectId; viewedAt: Date }>> {
    const user = await this.getUserById(userId);
    if (!user?.recentlyViewed) return [];

    return user.recentlyViewed
      .slice(-limit)
      .reverse();
  }

  async addMealPlan(
    userId: string,
    date: Date,
    recipeIds: string[]
  ): Promise<IUser | null> {
    const recipes = recipeIds.map(id => new ObjectId(id));

    return this.userRepo.update(userId, {
      $push: {
        mealPlans: {
          date,
          recipes
        }
      }
    } as any);
  }

  async getMealPlans(userId: string, startDate?: Date, endDate?: Date): Promise<Array<{ date: Date; recipes: ObjectId[] }>> {
    const user = await this.getUserById(userId);
    if (!user?.mealPlans) return [];

    let plans = user.mealPlans;

    if (startDate || endDate) {
      plans = plans.filter(plan => {
        if (startDate && plan.date < startDate) return false;
        if (endDate && plan.date > endDate) return false;
        return true;
      });
    }

    return plans;
  }

  async createShoppingList(
    userId: string,
    name: string,
    items: string[]
  ): Promise<IUser | null> {
    return this.userRepo.update(userId, {
      $push: {
        shoppingLists: {
          name,
          items,
          createdAt: new Date()
        }
      }
    } as any);
  }

  async getShoppingLists(userId: string): Promise<Array<{ name: string; items: string[]; createdAt: Date }>> {
    const user = await this.getUserById(userId);
    return user?.shoppingLists || [];
  }

  async deleteShoppingList(userId: string, listName: string): Promise<IUser | null> {
    return this.userRepo.update(userId, {
      $pull: { shoppingLists: { name: listName } }
    } as any);
  }
}
