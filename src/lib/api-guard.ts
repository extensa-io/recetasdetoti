import { NextResponse } from 'next/server';
import type { Session } from 'next-auth';
import { auth } from '@/auth';

/**
 * Shape of the session user after our `session()` callback enriches it
 * (see src/auth.ts). `authorization` is only present for users that exist
 * in the database.
 */
export interface SessionUser {
  id: string;
  email: string;
  name?: string | null;
  image?: string | null;
  authorization?: {
    isApproved: boolean;
    isAdmin: boolean;
    approvedAt?: Date;
    approvedBy?: string;
  };
}

export type GuardSuccess = { session: Session; user: SessionUser };
export type GuardResult = GuardSuccess | { response: NextResponse };

/** Standard `{ success: false, error }` JSON error response. */
export function fail(status: number, error: string): NextResponse {
  return NextResponse.json({ success: false, error }, { status });
}

/** Standard `{ success: true, data }` JSON success response. */
export function ok<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json({ success: true, data }, init);
}

/** Narrowing helper so callers can write `if (isDenied(gate)) return gate.response;`. */
export function isDenied(result: GuardResult): result is { response: NextResponse } {
  return 'response' in result;
}

/**
 * Require an authenticated, APPROVED user. Enforcement lives here (not just in
 * the NextAuth signIn callback) so the API surface is protected even for
 * lingering or newly-created unapproved sessions.
 */
export async function requireApproved(): Promise<GuardResult> {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;

  if (!user?.email) {
    return { response: fail(401, 'Unauthorized') };
  }
  if (user.authorization?.isApproved !== true) {
    return { response: fail(403, 'Your account is pending approval.') };
  }
  return { session: session!, user };
}

/**
 * Require an authenticated ADMIN user. Admins are approved by construction
 * (see `npm run setup-admin`), so an admin check implies approval.
 */
export async function requireAdmin(): Promise<GuardResult> {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;

  if (!user?.email) {
    return { response: fail(401, 'Unauthorized') };
  }
  if (user.authorization?.isAdmin !== true) {
    return { response: fail(403, 'Admin access required') };
  }
  return { session: session!, user };
}
