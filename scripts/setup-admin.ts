import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';

// Load environment variables
dotenv.config({ path: path.join(__dirname, '..', '.env') });

// Import the User model
import { User } from '../src/server/models';

const ADMIN_EMAIL = 'nestor.daza@gmail.com';

async function setupAdmin() {
  try {
    // Connect to MongoDB
    const MONGODB_URI = process.env.MONGODB_URI;
    if (!MONGODB_URI) {
      throw new Error('MONGODB_URI is not defined in environment variables');
    }

    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB');

    // Find or update the admin user
    console.log(`Looking for user: ${ADMIN_EMAIL}`);
    const user = await User.findOne({ email: ADMIN_EMAIL });

    if (!user) {
      console.log(`User ${ADMIN_EMAIL} not found in database.`);
      console.log('The user will be created when they first sign in with Google.');
      console.log('After they sign in, run this script again to make them an admin.');
    } else {
      // Update the user to be approved and admin
      user.authorization = {
        isApproved: true,
        isAdmin: true,
        approvedAt: new Date(),
        approvedBy: user._id, // Self-approved for first admin
      };

      await user.save();

      console.log('✅ Admin user updated successfully!');
      console.log(`User: ${user.name} (${user.email})`);
      console.log(`Admin: ${user.authorization.isAdmin}`);
      console.log(`Approved: ${user.authorization.isApproved}`);
    }

    // Close the connection
    await mongoose.connection.close();
    console.log('\nDatabase connection closed');
  } catch (error) {
    console.error('Error setting up admin:', error);
    process.exit(1);
  }
}

setupAdmin();