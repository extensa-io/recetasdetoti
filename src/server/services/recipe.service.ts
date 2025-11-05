import { IRecipe, getRecipeCollection } from '@/server/models/recipe.model';
import { ISearchLog, getSearchLogCollection } from '@/server/models/search-log.model';
import { RecipeRepository } from '@/server/repositories/recipe.repository';
import { EmbeddingService } from './embedding.service';
import { Filter, ObjectId } from 'mongodb';

export interface RecipeSearchOptions {
  query?: string;
  cuisine?: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  maxTime?: number;
  tags?: string[];
  page?: number;
  limit?: number;
  sortBy?: 'relevance' | 'rating' | 'createdAt' | 'totalTime';
  searchType?: 'text' | 'vector' | 'hybrid';
  userId?: string;
}

export interface RecipeSearchResult {
  recipes: IRecipe[];
  total: number;
  page: number;
  totalPages: number;
  searchType: 'text' | 'vector' | 'filter';
}

export class RecipeService {
  private recipeRepo: RecipeRepository;
  private embeddingService: EmbeddingService;

  constructor() {
    this.recipeRepo = new RecipeRepository();
    this.embeddingService = new EmbeddingService();
  }

  async searchRecipes(options: RecipeSearchOptions): Promise<RecipeSearchResult> {
    const startTime = Date.now();
    const {
      query,
      cuisine,
      difficulty,
      maxTime,
      tags,
      page = 1,
      limit = 12,
      sortBy = 'relevance',
      searchType = 'text',
      userId
    } = options;

    // Handle vector search
    if (searchType === 'vector' && query) {
      return this.vectorSearch(query, options, startTime);
    }

    // Handle hybrid search (combines text and vector)
    if (searchType === 'hybrid' && query) {
      return this.hybridSearch(query, options, startTime);
    }

    // Default to text search
    return this.textSearch(query || '', options, startTime);
  }

  async getRecipeById(id: string): Promise<IRecipe | null> {
    return this.recipeRepo.findById(id);
  }

  async createRecipe(data: Partial<IRecipe>, userId?: string): Promise<IRecipe> {
    const recipeData: Partial<IRecipe> = {
      ...data,
      createdBy: userId ? new ObjectId(userId) : undefined,
      rating: 0,
      reviewCount: 0
    };

    return this.recipeRepo.create(recipeData as any);
  }

  async updateRecipe(id: string, data: Partial<IRecipe>): Promise<IRecipe | null> {
    return this.recipeRepo.update(id, data);
  }

  async deleteRecipe(id: string): Promise<boolean> {
    return this.recipeRepo.delete(id);
  }

  async getPopularRecipes(limit: number = 10): Promise<IRecipe[]> {
    return this.recipeRepo.find(
      {},
      {
        sort: { rating: -1, reviewCount: -1 },
        limit
      }
    );
  }

  async getRecentRecipes(limit: number = 10): Promise<IRecipe[]> {
    return this.recipeRepo.find(
      {},
      {
        sort: { createdAt: -1 },
        limit
      }
    );
  }

  async getRecipesByCuisine(cuisine: string, limit: number = 10): Promise<IRecipe[]> {
    return this.recipeRepo.find(
      { cuisine },
      {
        sort: { rating: -1 },
        limit
      }
    );
  }

  async getSimilarRecipes(recipeId: string, limit: number = 6): Promise<IRecipe[]> {
    const recipe = await this.getRecipeById(recipeId);
    if (!recipe) return [];

    // Find recipes with similar tags and cuisine
    return this.recipeRepo.find(
      {
        _id: { $ne: new ObjectId(recipeId) },
        $or: [
          { cuisine: recipe.cuisine },
          { tags: { $in: recipe.tags || [] } }
        ]
      } as Filter<IRecipe>,
      {
        sort: { rating: -1 },
        limit
      }
    );
  }

  async getRecipeByTitle(title: string): Promise<IRecipe | null> {
    return this.recipeRepo.findByTitle(title);
  }

  async getTotalCount(): Promise<number> {
    return this.recipeRepo.count();
  }

  async getImportedCount(): Promise<number> {
    return this.recipeRepo.count({ source: 'markdown_import' });
  }

  async getStatsByCuisine(): Promise<any[]> {
    return this.recipeRepo.getCuisineStats();
  }

  async getStatsByDifficulty(): Promise<any[]> {
    return this.recipeRepo.getDifficultyStats();
  }

  async vectorSearch(query: string, options: RecipeSearchOptions, startTime: number): Promise<RecipeSearchResult> {
    const { cuisine, difficulty, maxTime, tags, page = 1, limit = 12, userId } = options;

    try {
      // Generate embedding for the query
      const queryEmbedding = await this.embeddingService.generateQueryEmbedding(query);

      // Build MongoDB aggregation pipeline for vector search
      const pipeline: any[] = [
        {
          $vectorSearch: {
            index: "vector_index",
            path: "embedding.vector",
            queryVector: queryEmbedding.embedding,
            numCandidates: limit * 10, // Search more candidates for better results
            limit: limit * 2 // Get more results to apply additional filters
          }
        }
      ];

      // Add filters if specified
      const matchConditions: any = {};
      if (cuisine) matchConditions.cuisine = cuisine;
      if (difficulty) matchConditions.difficulty = difficulty;
      if (maxTime) matchConditions.totalTime = { $lte: maxTime };
      if (tags && tags.length > 0) matchConditions.tags = { $in: tags };

      if (Object.keys(matchConditions).length > 0) {
        pipeline.push({ $match: matchConditions });
      }

      // Add score projection
      pipeline.push({
        $addFields: {
          score: { $meta: "vectorSearchScore" }
        }
      });

      // Pagination
      const skip = (page - 1) * limit;
      pipeline.push({ $skip: skip }, { $limit: limit });

      const recipeCollection = await getRecipeCollection();
      const recipes = await recipeCollection.aggregate(pipeline).toArray() as IRecipe[];
      const total = recipes.length; // Approximate, since we're limiting results

      // Log search
      await this.logSearch({
        userId,
        query,
        searchType: 'vector',
        resultsCount: total,
        filters: { cuisine, difficulty, maxTime, tags },
        responseTime: Date.now() - startTime
      });

      return {
        recipes,
        total,
        page,
        totalPages: Math.ceil(total / limit),
        searchType: 'vector'
      };

    } catch (error) {
      console.error('Vector search error:', error);
      // Fallback to text search
      return this.textSearch(query, options, startTime);
    }
  }

  async hybridSearch(query: string, options: RecipeSearchOptions, startTime: number): Promise<RecipeSearchResult> {
    const { limit = 12 } = options;

    try {
      // Get results from both text and vector search
      const [textResults, vectorResults] = await Promise.all([
        this.textSearch(query, { ...options, limit: Math.ceil(limit / 2) }, startTime),
        this.vectorSearch(query, { ...options, limit: Math.ceil(limit / 2) }, startTime)
      ]);

      // Combine and deduplicate results
      const combinedRecipes = new Map();
      
      // Add text search results with higher weight for exact matches
      textResults.recipes.forEach((recipe: any, index) => {
        combinedRecipes.set(recipe._id.toString(), {
          ...recipe,
          hybridScore: (textResults.recipes.length - index) * 0.6 + (recipe.score || 0) * 0.4
        });
      });

      // Add vector search results
      vectorResults.recipes.forEach((recipe: any, index) => {
        const id = recipe._id.toString();
        if (combinedRecipes.has(id)) {
          // Recipe exists from text search, boost the score
          const existing = combinedRecipes.get(id);
          existing.hybridScore += (vectorResults.recipes.length - index) * 0.4;
        } else {
          // New recipe from vector search
          combinedRecipes.set(id, {
            ...recipe,
            hybridScore: (vectorResults.recipes.length - index) * 0.4
          });
        }
      });

      // Sort by hybrid score and limit results
      const recipes = Array.from(combinedRecipes.values())
        .sort((a, b) => b.hybridScore - a.hybridScore)
        .slice(0, limit);

      const total = recipes.length;

      // Log search
      await this.logSearch({
        userId: options.userId,
        query,
        searchType: 'hybrid',
        resultsCount: total,
        filters: { 
          cuisine: options.cuisine, 
          difficulty: options.difficulty, 
          maxTime: options.maxTime, 
          tags: options.tags 
        },
        responseTime: Date.now() - startTime
      });

      return {
        recipes,
        total,
        page: options.page || 1,
        totalPages: Math.ceil(total / limit),
        searchType: 'vector'
      };

    } catch (error) {
      console.error('Hybrid search error:', error);
      // Fallback to text search
      return this.textSearch(query, options, startTime);
    }
  }

  private async textSearch(query: string, options: RecipeSearchOptions, startTime: number): Promise<RecipeSearchResult> {
    const {
      cuisine,
      difficulty,
      maxTime,
      tags,
      page = 1,
      limit = 12,
      sortBy = 'relevance',
      userId
    } = options;

    // Build filter
    const filter: Filter<IRecipe> = {} as Filter<IRecipe>;
    
    if (query && query.trim()) {
      filter.$text = { $search: query };
    }
    
    if (cuisine) {
      filter.cuisine = cuisine;
    }
    
    if (difficulty) {
      filter.difficulty = difficulty;
    }
    
    if (maxTime) {
      filter.totalTime = { $lte: maxTime };
    }
    
    if (tags && tags.length > 0) {
      filter.tags = { $in: tags };
    }

    // Determine search type
    const searchType = query ? 'text' : 'filter';

    // Build sort
    let sort: any = {};
    switch (sortBy) {
      case 'rating':
        sort = { rating: -1, reviewCount: -1 };
        break;
      case 'createdAt':
        sort = { createdAt: -1 };
        break;
      case 'totalTime':
        sort = { totalTime: 1 };
        break;
      case 'relevance':
      default:
        if (query) {
          sort = { score: { $meta: 'textScore' } };
        } else {
          sort = { rating: -1, createdAt: -1 };
        }
    }

    // Execute search
    const result = await this.recipeRepo.search(filter, {
      page,
      limit,
      sort,
      includeScore: !!query
    });

    // Log search for analytics
    if (query || filter) {
      await this.logSearch({
        userId,
        query: query || '',
        searchType,
        resultsCount: result.total,
        filters: { cuisine, difficulty, maxTime, tags },
        responseTime: Date.now() - startTime
      });
    }

    return {
      recipes: result.data,
      total: result.total,
      page: result.page,
      totalPages: result.totalPages,
      searchType: searchType as 'text' | 'vector' | 'filter'
    };
  }

  private async logSearch(data: any): Promise<void> {
    try {
      const searchLogCollection = await getSearchLogCollection();
      const now = new Date();
      await searchLogCollection.insertOne({
        ...data,
        createdAt: now,
        updatedAt: now
      });
    } catch (error) {
      console.error('Error logging search:', error);
    }
  }
}