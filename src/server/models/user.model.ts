import { Schema, model, models, Document } from 'mongoose';

export interface IUser extends Document {
  email: string;
  name?: string;
  image?: string;
  emailVerified?: Date;
  authorization?: {
    isApproved: boolean;
    isAdmin: boolean;
    approvedAt?: Date;
    approvedBy?: Schema.Types.ObjectId;
  };
  preferences?: {
    cuisine?: string[];
    dietaryRestrictions?: string[];
    allergies?: string[];
    skillLevel?: 'beginner' | 'intermediate' | 'advanced';
    preferredLanguage?: 'en' | 'es';
    servingSize?: number;
  };
  savedRecipes?: Schema.Types.ObjectId[];
  favoriteRecipes?: Schema.Types.ObjectId[];
  recentlyViewed?: Array<{
    recipeId: Schema.Types.ObjectId;
    viewedAt: Date;
  }>;
  mealPlans?: Array<{
    date: Date;
    recipes: Schema.Types.ObjectId[];
  }>;
  shoppingLists?: Array<{
    name: string;
    items: string[];
    createdAt: Date;
  }>;
  createdAt?: Date;
  updatedAt?: Date;
}

const UserSchema = new Schema<IUser>({
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    index: true
  },
  name: String,
  image: String,
  emailVerified: Date,
  authorization: {
    isApproved: {
      type: Boolean,
      default: false,
      index: true
    },
    isAdmin: {
      type: Boolean,
      default: false
    },
    approvedAt: Date,
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User'
    }
  },
  preferences: {
    cuisine: [String],
    dietaryRestrictions: [String],
    allergies: [String],
    skillLevel: {
      type: String,
      enum: ['beginner', 'intermediate', 'advanced'],
      default: 'intermediate'
    },
    preferredLanguage: {
      type: String,
      enum: ['en', 'es'],
      default: 'en'
    },
    servingSize: {
      type: Number,
      default: 4
    }
  },
  savedRecipes: [{
    type: Schema.Types.ObjectId,
    ref: 'Recipe'
  }],
  favoriteRecipes: [{
    type: Schema.Types.ObjectId,
    ref: 'Recipe'
  }],
  recentlyViewed: [{
    recipeId: {
      type: Schema.Types.ObjectId,
      ref: 'Recipe'
    },
    viewedAt: {
      type: Date,
      default: Date.now
    }
  }],
  mealPlans: [{
    date: Date,
    recipes: [{
      type: Schema.Types.ObjectId,
      ref: 'Recipe'
    }]
  }],
  shoppingLists: [{
    name: String,
    items: [String],
    createdAt: {
      type: Date,
      default: Date.now
    }
  }]
}, {
  timestamps: true
});

// Keep only last 20 recently viewed recipes
UserSchema.pre('save', function(next) {
  if (this.recentlyViewed && this.recentlyViewed.length > 20) {
    this.recentlyViewed = this.recentlyViewed.slice(-20);
  }
  next();
});

export const User = models.User || model<IUser>('User', UserSchema);