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

/**
 * Auth result in plain values rather than HTTP.
 *
 * Server Actions need the same approval check as route handlers, but a
 * `NextResponse` is meaningless in an action — it can only redirect or return
 * serialisable data. So the check lives here and `requireApproved()` is the
 * HTTP-shaped wrapper over it, keeping one implementation of the rule.
 */
export type ApprovedUserResult =
  | { ok: true; session: Session; user: SessionUser }
  | { ok: false; status: 401 | 403; error: string };

/** Standard `{ success: false, error }` JSON error response. */
export function fail(status: number, error: string): NextResponse {
  return NextResponse.json({ success: false, error }, { status });
}

/** Standard `{ success: true, data }` JSON success response. */
export function ok<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json({ success: true, data }, init);
}

/**
 * Read and parse a JSON request body, or produce a 400.
 *
 * A malformed body is a client error, so it must not surface as a 500. Routes
 * used to be split on this: some caught the parse and returned 400, others let
 * `request.json()` throw into the catch-all. This is the single implementation.
 */
export async function readJsonBody<T = Record<string, unknown>>(
  request: Request
): Promise<{ ok: true; body: T } | { ok: false; response: NextResponse }> {
  const body = await request.json().catch(() => null);
  if (body === null || typeof body !== 'object') {
    return { ok: false, response: fail(400, 'Invalid JSON body') };
  }
  return { ok: true, body: body as T };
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
export async function approvedUser(): Promise<ApprovedUserResult> {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;

  if (!user?.email) {
    return { ok: false, status: 401, error: 'Unauthorized' };
  }
  if (user.authorization?.isApproved !== true) {
    return { ok: false, status: 403, error: 'Your account is pending approval.' };
  }
  return { ok: true, session: session!, user };
}

export async function requireApproved(): Promise<GuardResult> {
  const result = await approvedUser();
  if (!result.ok) {
    return { response: fail(result.status, result.error) };
  }
  return { session: result.session, user: result.user };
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
