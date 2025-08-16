export interface Recipe {
  _id?: string;
  title: string;
  description?: string;
  ingredients: string[];
  instructions: string[];
  preparationTime?: number; // in minutes
  cookingTime?: number; // in minutes
  servings?: number;
  difficulty?: 'easy' | 'medium' | 'hard';
  cuisine?: string;
  tags?: string[];
  imageUrl?: string;
  createdAt?: Date;
  updatedAt?: Date;
  createdBy?: string; // user ID
}

export interface User {
  _id?: string;
  email: string;
  name: string;
  password: string;
  preferences?: {
    cuisine?: string[];
    dietaryRestrictions?: string[];
    preferredLanguage?: 'en' | 'es';
  };
  createdAt?: Date;
  updatedAt?: Date;
}

export interface SearchRequest {
  query: string;
  filters?: {
    cuisine?: string;
    difficulty?: string;
    maxPreparationTime?: number;
    tags?: string[];
  };
  limit?: number;
  offset?: number;
}

export interface SearchResponse {
  recipes: Recipe[];
  total: number;
  page: number;
  totalPages: number;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}