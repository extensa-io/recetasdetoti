import { Schema, model, models, Document } from 'mongoose';

export interface IRecipe extends Document {
  title: string;
  content: string; // Markdown content of the recipe
  difficulty?: 'easy' | 'medium' | 'hard';
  cuisine?: string;
  category?: string[];
  tags?: string[];
  imageUrl?: string;
  rating?: number;
  reviewCount?: number;
  embeddings?: number[]; // For vector search
  searchText?: string; // Extracted text for search indexing
  source?: string; // Where the recipe came from (e.g., 'markdown_import')
  createdBy?: Schema.Types.ObjectId;
  createdAt?: Date;
  updatedAt?: Date;
}

const RecipeSchema = new Schema<IRecipe>({
  title: { 
    type: String, 
    required: true,
    index: true 
  },
  content: {
    type: String,
    required: true
  },
  difficulty: {
    type: String,
    enum: ['easy', 'medium', 'hard']
  },
  cuisine: { 
    type: String, 
    index: true 
  },
  category: [String],
  tags: [{ 
    type: String, 
    index: true 
  }],
  imageUrl: String,
  rating: {
    type: Number,
    min: 0,
    max: 5,
    default: 0
  },
  reviewCount: {
    type: Number,
    default: 0
  },
  embeddings: [Number],
  searchText: String,
  source: String,
  createdBy: {
    type: Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true
});

// Indexes for search
RecipeSchema.index({ title: 'text', content: 'text', searchText: 'text' });
RecipeSchema.index({ cuisine: 1, difficulty: 1 });
RecipeSchema.index({ tags: 1 });
RecipeSchema.index({ createdAt: -1 });
RecipeSchema.index({ rating: -1 });

// Vector search index for embeddings (MongoDB Atlas Vector Search)
// Note: This creates the index structure, but the actual vector index
// must be created in MongoDB Atlas using the Atlas UI or mongocli
RecipeSchema.index({ 
  embeddings: "2dsphere" 
}, { 
  name: "vector_index",
  background: true 
});

// Pre-save hook to generate searchText from markdown content
RecipeSchema.pre('save', function(next) {
  if (this.isModified('title') || this.isModified('content') || this.isModified('tags')) {
    // Extract text from markdown content (remove markdown syntax)
    const cleanContent = this.content
      ?.replace(/#{1,6}\s+/g, '') // Remove headers
      ?.replace(/\*{1,2}(.*?)\*{1,2}/g, '$1') // Remove bold/italic
      ?.replace(/\[(.*?)\]\(.*?\)/g, '$1') // Remove links
      ?.replace(/`(.*?)`/g, '$1') // Remove code blocks
      ?.replace(/[-*+]\s+/g, '') // Remove list markers
      ?.replace(/\d+\.\s+/g, '') // Remove numbered list markers
      ?.replace(/\n/g, ' ') // Replace newlines with spaces
      ?.trim() || '';
    
    this.searchText = `${this.title} ${cleanContent} ${(this.tags || []).join(' ')}`.toLowerCase();
  }
  
  next();
});

export const Recipe = models.Recipe || model<IRecipe>('Recipe', RecipeSchema);