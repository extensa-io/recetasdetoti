import NextAuth from 'next-auth';
import Google from 'next-auth/providers/google';
import { MongoDBAdapter } from '@auth/mongodb-adapter';
import clientPromise from './lib/mongodb';
import { getUserCollection } from '@/server/models/user.model';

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
      if (!user.email) return false;

      const userCollection = await getUserCollection();
      const dbUser = await userCollection.findOne({ email: user.email });

      // Deny both brand-new and existing-but-unapproved users. The adapter
      // still persists a new user record (so an admin can approve them later),
      // but returning the redirect prevents an unapproved session from being
      // issued. Approval is also re-checked at the API layer (see api-guard).
      if (!dbUser?.authorization?.isApproved) {
        return '/auth/not-approved';
      }

      return true;
    },
    async session({ session, user }) {
      if (session?.user) {
        // The MongoDB adapter already loaded the full user document, so read
        // authorization from it directly instead of issuing another query.
        (session.user as any).id = (user as any).id;

        const authorization = (user as any).authorization;
        if (authorization) {
          (session.user as any).authorization = {
            isApproved: authorization.isApproved,
            isAdmin: authorization.isAdmin,
            approvedAt: authorization.approvedAt,
            approvedBy: authorization.approvedBy?.toString(),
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
});
