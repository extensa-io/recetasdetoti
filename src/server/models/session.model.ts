import { Schema, model, models, Document } from 'mongoose';

export interface ISession extends Document {
  sessionToken: string;
  userId: Schema.Types.ObjectId;
  expires: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

const SessionSchema = new Schema<ISession>({
  sessionToken: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  userId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  expires: {
    type: Date,
    required: true,
    index: true
  }
}, {
  timestamps: true
});

export const Session = models.Session || model<ISession>('Session', SessionSchema);