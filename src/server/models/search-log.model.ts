import { Schema, model, models, Document } from 'mongoose';

export interface ISearchLog extends Document {
  userId?: Schema.Types.ObjectId;
  query: string;
  searchType: 'text' | 'vector' | 'ai';
  resultsCount: number;
  clickedResults?: Array<{
    recipeId: Schema.Types.ObjectId;
    position: number;
    clickedAt: Date;
  }>;
  filters?: {
    cuisine?: string;
    difficulty?: string;
    maxTime?: number;
    tags?: string[];
  };
  sessionId?: string;
  responseTime?: number; // in milliseconds
  createdAt?: Date;
}

const SearchLogSchema = new Schema<ISearchLog>({
  userId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    index: true
  },
  query: {
    type: String,
    required: true,
    index: true
  },
  searchType: {
    type: String,
    enum: ['keyword', 'full-text', 'vector', 'ai'],
    required: true
  },
  resultsCount: {
    type: Number,
    required: true
  },
  clickedResults: [{
    recipeId: {
      type: Schema.Types.ObjectId,
      ref: 'Recipe'
    },
    position: Number,
    clickedAt: {
      type: Date,
      default: Date.now
    }
  }],
  filters: {
    cuisine: String,
    difficulty: String,
    maxTime: Number,
    tags: [String]
  },
  sessionId: String,
  responseTime: Number
}, {
  timestamps: true
});

// Index for analytics
SearchLogSchema.index({ createdAt: -1 });
SearchLogSchema.index({ query: 1, createdAt: -1 });

export const SearchLog = models.SearchLog || model<ISearchLog>('SearchLog', SearchLogSchema);