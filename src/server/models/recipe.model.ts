import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/mongodb';

export interface RecipeEmbedding {
  vector: number[];
  model: string;
  createdAt: Date;
}

export interface VocabEntry {
  word: string;
  translation: string;
}

export interface BilingualIngredient {
  original: string;
  english: string;
}

export interface BilingualStep {
  original: string;
  english: string;
  vocab: VocabEntry[];
}

export interface BilingualData {
  ingredients: BilingualIngredient[];
  steps: BilingualStep[];
  vocabLegend: VocabEntry[];
}

export type RecipeLanguage = 'en' | 'es' | 'it' | 'fr' | 'pt';

export interface IRecipe {
  _id?: ObjectId;
  title: string;
  slug: string;
  content: string;
  language?: RecipeLanguage;
  originalContent?: string;
  bilingualData?: BilingualData;
  difficulty?: 'easy' | 'medium' | 'hard';
  cuisine?: string;
  category?: string[];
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

/** A recipe as rendered in the browse list: no content, no embedding vector. */
export interface RecipeListItem {
  _id: string;
  slug: string;
  title: string;
  difficulty?: string;
  cuisine?: string;
  language?: string;
}

/**
 * The full browse list, title-sorted. Shared by the home page (server-rendered)
 * and GET /api/recipes so the two cannot drift apart. `_id` is returned as a
 * string so the result can cross the server/client boundary directly.
 */
export async function listRecipes(): Promise<RecipeListItem[]> {
  const recipesCollection = await getRecipeCollection();
  const recipes = await recipesCollection
    .find({})
    .project<{
      _id: ObjectId;
      slug: string;
      title: string;
      difficulty?: string;
      cuisine?: string;
      language?: string;
    }>({ title: 1, slug: 1, _id: 1, difficulty: 1, cuisine: 1, language: 1 })
    .sort({ title: 1 })
    .toArray();

  return recipes.map((recipe) => ({
    _id: recipe._id.toString(),
    slug: recipe.slug,
    title: recipe.title,
    difficulty: recipe.difficulty,
    cuisine: recipe.cuisine,
    language: recipe.language,
  }));
}

/**
 * Hybrid Search - Combines vector search and full-text search using $scoreFusion.
 * Requires: recipe_vector_index and recipe_search_index on MongoDB Atlas 8.0+
 */
export async function searchRecipesHybrid(
  query: string,
  queryVector: number[],
  options: {
    limit?: number;
    cuisine?: string;
    difficulty?: string;
  } = {}
) {
  const collection = await getRecipeCollection();
  const { limit = 10, cuisine, difficulty } = options;

  // Over-fetch inside each sub-pipeline so fusion has enough candidates.
  const innerLimit = Math.max(limit * 3, 30);
  // ANN candidate pool, capped so large `limit` values don't blow up the scan.
  const numCandidates = Math.min(innerLimit * 10, 1000);

  const wildcardTerms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 1)
    .map((t) => `${t}*`);

  const textFilters = [
    ...(cuisine ? [{ equals: { path: 'cuisine', value: cuisine } }] : []),
    ...(difficulty ? [{ equals: { path: 'difficulty', value: difficulty } }] : []),
  ];

  const vectorFilter =
    cuisine || difficulty
      ? {
          filter: {
            $and: [
              ...(cuisine ? [{ cuisine: { $eq: cuisine } }] : []),
              ...(difficulty ? [{ difficulty: { $eq: difficulty } }] : []),
            ],
          },
        }
      : {};

  const pipeline: any[] = [
    {
      $rankFusion: {
        input: {
          pipelines: {
            vector: [
              {
                $vectorSearch: {
                  index: 'recipe_vector_index',
                  path: 'embedding.vector',
                  queryVector,
                  numCandidates,
                  limit: innerLimit,
                  ...vectorFilter,
                },
              },
            ],
            text: [
              {
                $search: {
                  index: 'recipe_search_index',
                  compound: {
                    should: [
                      {
                        text: {
                          query,
                          path: ['title', 'content', 'searchText'],
                          fuzzy: { maxEdits: 1 },
                        },
                      },
                      {
                        wildcard: {
                          query: wildcardTerms,
                          path: 'searchText',
                          allowAnalyzedField: true,
                        },
                      },
                    ],
                    minimumShouldMatch: 1,
                    ...(textFilters.length > 0 ? { filter: textFilters } : {}),
                  },
                },
              },
              { $limit: innerLimit },
            ],
          },
        },
        combination: {
          weights: { vector: 0.5, text: 0.5 },
        },
      },
    },
    { $limit: limit },
    {
      $project: {
        title: 1,
        slug: 1,
        difficulty: 1,
        cuisine: 1,
        rating: 1,
        reviewCount: 1,
        score: { $meta: 'searchScore' },
        'embedding.model': 1,
        'embedding.createdAt': 1,
      },
    },
  ];

  return collection.aggregate(pipeline).toArray();
}