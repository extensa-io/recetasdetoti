import { getRecipeCollection, IRecipe } from '@/server/models/recipe.model';
import { BaseRepository, PaginationOptions, PaginatedResult } from './base.repository';
import { Collection, Filter, ObjectId } from 'mongodb';

export class RecipeRepository extends BaseRepository<IRecipe> {
  protected async getCollection(): Promise<Collection<IRecipe>> {
    return getRecipeCollection();
  }

  async search(
    filter: Filter<IRecipe>,
    options: PaginationOptions = {}
  ): Promise<PaginatedResult<IRecipe>> {
    // Exclude embedding vector by default for performance (keep metadata)
    const searchOptions: PaginationOptions = {
      ...options,
      projection: { 'embedding.vector': 0, ...options.projection }
    };

    return super.search(filter, searchOptions);
  }

  async findByTitle(title: string): Promise<IRecipe | null> {
    const collection = await this.getCollection();
    return collection.findOne({ title });
  }

  async findByCuisine(cuisine: string, limit: number = 10): Promise<IRecipe[]> {
    return this.find(
      { cuisine } as Filter<IRecipe>,
      {
        sort: { rating: -1, createdAt: -1 },
        limit,
        projection: { 'embedding.vector': 0 }
      }
    );
  }

  async findByTags(tags: string[], limit: number = 10): Promise<IRecipe[]> {
    return this.find(
      { tags: { $in: tags } } as Filter<IRecipe>,
      {
        sort: { rating: -1 },
        limit,
        projection: { 'embedding.vector': 0 }
      }
    );
  }

  async findByDifficulty(difficulty: string, limit: number = 10): Promise<IRecipe[]> {
    return this.find(
      { difficulty } as Filter<IRecipe>,
      {
        sort: { rating: -1 },
        limit,
        projection: { 'embedding.vector': 0 }
      }
    );
  }

  async searchByText(query: string, options: PaginationOptions = {}): Promise<PaginatedResult<IRecipe>> {
    const filter: Filter<IRecipe> = {
      $text: { $search: query }
    } as Filter<IRecipe>;

    const searchOptions: PaginationOptions = {
      includeScore: true,
      projection: { 'embedding.vector': 0 },
      ...options
    };

    return this.search(filter, searchOptions);
  }

  async getPopular(limit: number = 10): Promise<IRecipe[]> {
    return this.find(
      {},
      {
        sort: { rating: -1, reviewCount: -1 },
        limit,
        projection: { 'embedding.vector': 0 }
      }
    );
  }

  async getRecent(limit: number = 10): Promise<IRecipe[]> {
    return this.find(
      {},
      {
        sort: { createdAt: -1 },
        limit,
        projection: { 'embedding.vector': 0 }
      }
    );
  }

  async getTrending(limit: number = 10): Promise<IRecipe[]> {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    return this.find(
      {
        createdAt: { $gte: thirtyDaysAgo },
        rating: { $gte: 4.0 }
      } as Filter<IRecipe>,
      {
        sort: { rating: -1, reviewCount: -1 },
        limit,
        projection: { 'embedding.vector': 0 }
      }
    );
  }

  async getByAuthor(authorId: string | ObjectId, options: PaginationOptions = {}): Promise<PaginatedResult<IRecipe>> {
    const objectId = typeof authorId === 'string' ? new ObjectId(authorId) : authorId;
    return this.search(
      { createdBy: objectId } as Filter<IRecipe>,
      {
        sort: { createdAt: -1 },
        projection: { 'embedding.vector': 0 },
        ...options
      }
    );
  }

  async updateRating(recipeId: string, newRating: number, reviewCount: number): Promise<IRecipe | null> {
    return this.update(recipeId, {
      rating: newRating,
      reviewCount
    } as Partial<IRecipe>);
  }

  async incrementViewCount(recipeId: string | ObjectId): Promise<IRecipe | null> {
    const collection = await this.getCollection();
    const objectId = typeof recipeId === 'string' ? new ObjectId(recipeId) : recipeId;

    const result = await collection.findOneAndUpdate(
      { _id: objectId } as Filter<IRecipe>,
      { $inc: { viewCount: 1 } as any },
      { returnDocument: 'after' }
    );

    return result || null;
  }

  async getSimilarByTags(recipeId: string | ObjectId, tags: string[], limit: number = 6): Promise<IRecipe[]> {
    const objectId = typeof recipeId === 'string' ? new ObjectId(recipeId) : recipeId;
    return this.find(
      {
        _id: { $ne: objectId },
        tags: { $in: tags }
      } as Filter<IRecipe>,
      {
        sort: { rating: -1 },
        limit,
        projection: { 'embedding.vector': 0 }
      }
    );
  }

  async getSimilarByCuisine(recipeId: string | ObjectId, cuisine: string, limit: number = 6): Promise<IRecipe[]> {
    const objectId = typeof recipeId === 'string' ? new ObjectId(recipeId) : recipeId;
    return this.find(
      {
        _id: { $ne: objectId },
        cuisine
      } as Filter<IRecipe>,
      {
        sort: { rating: -1 },
        limit,
        projection: { 'embedding.vector': 0 }
      }
    );
  }

  async getRandomRecipes(limit: number = 5): Promise<IRecipe[]> {
    return this.aggregate([
      { $sample: { size: limit } },
      { $project: { 'embedding.vector': 0 } }
    ]);
  }

  async getCuisineStats(): Promise<any[]> {
    return this.aggregate([
      {
        $group: {
          _id: '$cuisine',
          count: { $sum: 1 },
          avgRating: { $avg: '$rating' }
        }
      },
      { $sort: { count: -1 } },
      { $limit: 20 }
    ]);
  }

  async getTagStats(): Promise<any[]> {
    return this.aggregate([
      { $unwind: '$tags' },
      {
        $group: {
          _id: '$tags',
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1 } },
      { $limit: 50 }
    ]);
  }

  async getDifficultyStats(): Promise<any[]> {
    return this.aggregate([
      {
        $group: {
          _id: '$difficulty',
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1 } }
    ]);
  }
}
