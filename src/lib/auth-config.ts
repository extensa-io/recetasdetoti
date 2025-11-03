import { NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import { MongoDBAdapter } from '@auth/mongodb-adapter';
import clientPromise from './mongodb';
import { getUserCollection } from '@/server/models/user.model';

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
      // Check if user is approved
      if (!user.email) return false;

      const userCollection = await getUserCollection();
      const dbUser = await userCollection.findOne({ email: user.email });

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
        // Get full user data from MongoDB
        const userCollection = await getUserCollection();
        const dbUser = await userCollection.findOne({ email: user.email || '' });

        // Add user ID to session
        (session.user as any).id = (user as any).id;

        if (dbUser?.authorization) {
          (session.user as any).authorization = {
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
