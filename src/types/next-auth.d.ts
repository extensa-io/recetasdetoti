import type { ObjectId } from 'mongodb';
import type { DefaultSession } from 'next-auth';

/**
 * Module augmentation for NextAuth.
 *
 * `session.user.id` and `session.user.authorization` are added by our `session`
 * callback (see src/auth.ts) and read by every route guard. Declaring them here
 * rather than casting through `any` at each site means a typo in the guard is a
 * compile error instead of a silent `undefined` that reads as "not approved".
 */

/** Access-control block on the user document and on the session. */
export interface UserAuthorization {
  isApproved: boolean;
  isAdmin: boolean;
  approvedAt?: Date;
  /**
   * An `ObjectId` as stored, a string once serialised onto the session.
   *
   * Both, in one type, on purpose: for the database session strategy NextAuth
   * types the callback's `session.user` as an intersection with `AdapterUser`,
   * so declaring the two shapes separately would intersect `ObjectId` with
   * `string` and leave the field unwritable.
   */
  approvedBy?: ObjectId | string;
}

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      authorization?: UserAuthorization;
    } & DefaultSession['user'];
  }
}

declare module '@auth/core/adapters' {
  interface AdapterUser {
    authorization?: UserAuthorization;
  }
}
