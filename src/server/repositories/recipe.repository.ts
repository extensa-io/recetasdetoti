import { Recipe, IRecipe } from '@/server/models/recipe.model';
import { BaseRepository, PaginationOptions, PaginatedResult } from './base.repository';
import { FilterQuery } from 'mongoose';

export class RecipeRepository extends BaseRepository<IRecipe> {
  constructor() {
    super(Recipe);
  }

  async search(
    filter: FilterQuery<IRecipe>,
    options: PaginationOptions = {}
  ): Promise<PaginatedResult<IRecipe>> {
    // Default population for recipe search
    const searchOptions = {
      populate: 'createdBy',
      select: '-embeddings', // Exclude large embedding arrays from search results
      ...options
    };

    return super.search(filter, searchOptions);
  }

  async findByTitle(title: string): Promise<IRecipe | null> {
    return this.model.findOne({ title }).exec();
  }

  async findByCuisine(cuisine: string, limit: number = 10): Promise<IRecipe[]> {
    return this.find(
      { cuisine },
      {
        sort: { rating: -1, createdAt: -1 },
        limit,
        select: '-embeddings'
      }
    );
  }

  async findByTags(tags: string[], limit: number = 10): Promise<IRecipe[]> {
    return this.find(
      { tags: { $in: tags } },
      {
        sort: { rating: -1 },
        limit,
        select: '-embeddings'
      }
    );
  }

  async findByDifficulty(difficulty: string, limit: number = 10): Promise<IRecipe[]> {
    return this.find(
      { difficulty },
      {
        sort: { rating: -1 },
        limit,
        select: '-embeddings'
      }
    );
  }

  async findByMaxTime(maxTime: number, limit: number = 10): Promise<IRecipe[]> {
    return this.find(
      { totalTime: { $lte: maxTime } },
      {
        sort: { totalTime: 1 },
        limit,
        select: '-embeddings'
      }
    );
  }

  async searchByText(query: string, options: PaginationOptions = {}): Promise<PaginatedResult<IRecipe>> {
    const filter = {
      $text: { $search: query }
    };

    const searchOptions = {
      sort: { score: { $meta: 'textScore' } },
      includeScore: true,
      select: '-embeddings',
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
        select: '-embeddings'
      }
    );
  }

  async getRecent(limit: number = 10): Promise<IRecipe[]> {
    return this.find(
      {},
      {
        sort: { createdAt: -1 },
        limit,
        select: '-embeddings'
      }
    );
  }

  async getTrending(limit: number = 10): Promise<IRecipe[]> {
    // Get recipes created in the last 30 days with good ratings
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    return this.find(
      {
        createdAt: { $gte: thirtyDaysAgo },
        rating: { $gte: 4.0 }
      },
      {
        sort: { rating: -1, reviewCount: -1 },
        limit,
        select: '-embeddings'
      }
    );
  }

  async getByAuthor(authorId: string, options: PaginationOptions = {}): Promise<PaginatedResult<IRecipe>> {
    return this.search(
      { createdBy: authorId },
      {
        sort: { createdAt: -1 },
        select: '-embeddings',
        ...options
      }
    );
  }

  async updateRating(recipeId: string, newRating: number, reviewCount: number): Promise<IRecipe | null> {
    return this.update(recipeId, {
      rating: newRating,
      reviewCount
    });
  }

  async incrementViewCount(recipeId: string): Promise<IRecipe | null> {
    return this.model.findByIdAndUpdate(
      recipeId,
      { $inc: { viewCount: 1 } },
      { new: true }
    ).exec();
  }

  async getSimilarByTags(recipeId: string, tags: string[], limit: number = 6): Promise<IRecipe[]> {
    return this.find(
      {
        _id: { $ne: recipeId },
        tags: { $in: tags }
      },
      {
        sort: { rating: -1 },
        limit,
        select: '-embeddings'
      }
    );
  }

  async getSimilarByCuisine(recipeId: string, cuisine: string, limit: number = 6): Promise<IRecipe[]> {
    return this.find(
      {
        _id: { $ne: recipeId },
        cuisine
      },
      {
        sort: { rating: -1 },
        limit,
        select: '-embeddings'
      }
    );
  }

  async getRandomRecipes(limit: number = 5): Promise<IRecipe[]> {
    const randomRecipes = await this.aggregate([
      { $sample: { size: limit } },
      { $project: { embeddings: 0 } } // Exclude embeddings
    ]);

    return randomRecipes;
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
      {
        $sort: { count: -1 }
      },
      {
        $limit: 20
      }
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
      {
        $sort: { count: -1 }
      },
      {
        $limit: 50
      }
    ]);
  }

  async getDifficultyStats(): Promise<any[]> {
    return this.aggregate([
      {
        $group: {
          _id: '$difficulty',
          count: { $sum: 1 },
          avgTime: { $avg: '$totalTime' }
        }
      },
      {
        $sort: { count: -1 }
      }
    ]);
  }
}