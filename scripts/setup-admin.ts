#!/usr/bin/env tsx

import dotenv from 'dotenv';
import path from 'path';
import { getDb } from '../src/lib/mongodb';
import { getUserCollection, ensureUserIndexes } from '../src/server/models/user.model';

// Load environment variables
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const ADMIN_EMAIL = 'nestor.daza@gmail.com';

async function setupAdmin() {
  try {
    // Connect to MongoDB
    const MONGODB_URI = process.env.MONGODB_URI;
    if (!MONGODB_URI) {
      throw new Error('MONGODB_URI is not defined in environment variables');
    }

    console.log('Connecting to MongoDB...');
    const db = await getDb();
    console.log('Connected to MongoDB');

    // Ensure indexes
    await ensureUserIndexes();

    // Get user collection
    const userCollection = await getUserCollection();

    // Find the admin user
    console.log(`Looking for user: ${ADMIN_EMAIL}`);
    const user = await userCollection.findOne({ email: ADMIN_EMAIL });

    if (!user) {
      console.log(`User ${ADMIN_EMAIL} not found in database.`);
      console.log('The user will be created when they first sign in with Google.');
      console.log('After they sign in, run this script again to make them an admin.');
    } else {
      // Update the user to be approved and admin
      const result = await userCollection.findOneAndUpdate(
        { email: ADMIN_EMAIL },
        {
          $set: {
            'authorization.isApproved': true,
            'authorization.isAdmin': true,
            'authorization.approvedAt': new Date(),
            'authorization.approvedBy': user._id,
            updatedAt: new Date()
          }
        },
        { returnDocument: 'after' }
      );

      if (result) {
        console.log('✅ Admin user updated successfully!');
        console.log(`User: ${result.name} (${result.email})`);
        console.log(`Admin: ${result.authorization?.isAdmin}`);
        console.log(`Approved: ${result.authorization?.isApproved}`);
      }
    }

    console.log('\nAdmin setup completed');
    process.exit(0);
  } catch (error) {
    console.error('Error setting up admin:', error);
    process.exit(1);
  }
}

setupAdmin();
