import { NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import { MongoDBAdapter } from '@auth/mongodb-adapter';
import clientPromise from './mongodb';
import connectDB from './mongoose';
import { User } from '@/server/models';

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  ],
  adapter: MongoDBAdapter(clientPromise) as any,
  session: {
    strategy: 'database',
  },
  callbacks: {
    async signIn({ user, account, profile }) {
      // Connect to MongoDB using mongoose to access our models
      await connectDB();

      // Check if user is approved
      const dbUser = await User.findOne({ email: user.email });

      if (!dbUser) {
        // New user - will be created by adapter, but not approved yet
        return true;
      }

      // Check if user is approved
      if (!dbUser.authorization?.isApproved) {
        // Redirect to a custom "not approved" page
        return '/auth/not-approved';
      }

      return true;
    },
    async session({ session, user }) {
      if (session?.user) {
        // Connect to MongoDB using mongoose to get full user data
        await connectDB();
        const dbUser = await User.findOne({ email: user.email });

        session.user.id = user.id;

        if (dbUser?.authorization) {
          session.user.authorization = {
            isApproved: dbUser.authorization.isApproved,
            isAdmin: dbUser.authorization.isAdmin,
            approvedAt: dbUser.authorization.approvedAt,
            approvedBy: dbUser.authorization.approvedBy?.toString(),
          };
        }
      }
      return session;
    },
  },
  pages: {
    signIn: '/auth/signin',
    error: '/auth/error',
  },
  secret: process.env.NEXTAUTH_SECRET,
};