import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';

export interface RecipeEmbedding {
  vector: number[];
  model: string;
  createdAt: Date;
}

export interface IRecipe {
  _id?: ObjectId;
  title: string;
  slug: string;
  content: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  cuisine?: string;
  category?: string[];
  tags?: string[];
  servings?: string | null;
  prepTime?: string | null;
  cookTime?: string | null;
  imageUrl?: string;
  rating?: number;
  reviewCount?: number;
  embedding?: RecipeEmbedding;
  searchText?: string;
  source?: string;
  createdBy?: ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

export async function getRecipeCollection() {
  const db = await getDb();
  return db.collection<IRecipe>('recipes');
}

/**
 * Atlas Search - Full-text search using Atlas Search index
 * Requires: recipe_search_index to be created on Atlas
 */
export async function searchRecipesFullText(
  query: string,
  options: {
    limit?: number;
    skip?: number;
    cuisine?: string;
    difficulty?: string;
    tags?: string[];
  } = {}
) {
  const collection = await getRecipeCollection();
  const { limit = 10, skip = 0, cuisine, difficulty, tags } = options;

  const pipeline: any[] = [
    {
      $search: {
        index: 'recipe_search_index',
        compound: {
          must: [
            {
              text: {
                query,
                path: ['title', 'content', 'searchText'],
                fuzzy: {
                  maxEdits: 1,
                },
              },
            },
          ],
          filter: [
            ...(cuisine ? [{ equals: { path: 'cuisine', value: cuisine } }] : []),
            ...(difficulty ? [{ equals: { path: 'difficulty', value: difficulty } }] : []),
            ...(tags && tags.length > 0
              ? [
                  {
                    in: {
                      path: 'tags',
                      value: tags,
                    },
                  },
                ]
              : []),
          ],
        },
      },
    },
    {
      $addFields: {
        score: { $meta: 'searchScore' },
      },
    },
    { $skip: skip },
    { $limit: limit },
    {
      $project: {
        title: 1,
        slug: 1,
        difficulty: 1,
        cuisine: 1,
        tags: 1,
        rating: 1,
        reviewCount: 1,
        score: 1,
        'embedding.model': 1,
        'embedding.createdAt': 1,
      },
    },
  ];

  return collection.aggregate(pipeline).toArray();
}

/**
 * Vector Search - Semantic search using Vector Search index
 * Requires: recipe_vector_index to be created on Atlas
 */
export async function searchRecipesVector(
  queryVector: number[],
  options: {
    limit?: number;
    cuisine?: string;
    difficulty?: string;
  } = {}
) {
  const collection = await getRecipeCollection();
  const { limit = 10, cuisine, difficulty } = options;

  const pipeline: any[] = [
    {
      $vectorSearch: {
        index: 'recipe_vector_index',
        path: 'embedding.vector',
        queryVector,
        numCandidates: limit * 10, // Consider more candidates for better results
        limit,
        filter: {
          ...(cuisine || difficulty
            ? {
                $and: [
                  ...(cuisine ? [{ cuisine: { $eq: cuisine } }] : []),
                  ...(difficulty ? [{ difficulty: { $eq: difficulty } }] : []),
                ],
              }
            : {}),
        },
      },
    },
    {
      $addFields: {
        score: { $meta: 'vectorSearchScore' },
      },
    },
    {
      $project: {
        title: 1,
        slug: 1,
        difficulty: 1,
        cuisine: 1,
        tags: 1,
        rating: 1,
        reviewCount: 1,
        score: 1,
        'embedding.model': 1,
        'embedding.createdAt': 1,
      },
    },
  ];

  return collection.aggregate(pipeline).toArray();
}