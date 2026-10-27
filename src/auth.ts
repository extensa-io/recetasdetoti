import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import { MongoDBAdapter } from '@auth/mongodb-adapter';
import clientPromise from './lib/mongodb';

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  ],
  adapter: MongoDBAdapter(clientPromise),
  session: {
    strategy: 'database',
  },
  callbacks: {
    async signIn({ user }) {
      // Any Google account with an email can access the cookbook. Admin
      // authorization is preserved separately on the adapter user record.
      return Boolean(user.email);
    },
    async session({ session, user }) {
      if (session?.user) {
        // The MongoDB adapter already loaded the full user document, so read
        // authorization from it directly instead of issuing another query.
        session.user.id = user.id;

        const authorization = user.authorization;
        session.user.authorization = {
          // Retain this legacy field as true for compatibility; it no longer
          // gates sign-in or cookbook access.
          isApproved: true,
          isAdmin: authorization?.isAdmin === true,
          approvedAt: authorization?.approvedAt,
          approvedBy: authorization?.approvedBy?.toString(),
        };
      }
      return session;
    },
  },
  pages: {
    signIn: '/auth/signin',
    error: '/auth/error',
  },
  secret: process.env.NEXTAUTH_SECRET,
});
