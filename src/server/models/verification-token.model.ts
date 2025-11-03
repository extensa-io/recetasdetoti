import { Schema, model, models, Document } from 'mongoose';

export interface IVerificationToken extends Document {
  identifier: string;
  token: string;
  expires: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const VerificationTokenSchema = new Schema<IVerificationToken>({
  identifier: {
    type: String,
    required: true
  },
  token: {
    type: String,
    required: true,
    unique: true
  },
  expires: {
    type: Date,
    required: true
  }
}, {
  timestamps: true
});

// Compound index for identifier + token
VerificationTokenSchema.index({ identifier: 1, token: 1 }, { unique: true });

export const VerificationToken = models.VerificationToken || model<IVerificationToken>('VerificationToken', VerificationTokenSchema);