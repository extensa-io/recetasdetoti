import { NextResponse } from 'next/server';
import type { Session } from 'next-auth';
import { auth } from '@/auth';

/**
 * Shape of the session user after our `session()` callback enriches it
 * (see src/auth.ts). Google-authenticated users can access cookbook features;
 * authorization is retained only for admin capabilities and legacy data.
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
 * Server Actions need the same authentication check as route handlers, but a
 * `NextResponse` is meaningless in an action — it can only redirect or return
 * serialisable data. So the check lives here and `requireApproved()` is the
 * HTTP-shaped wrapper over it. The historical name remains for route stability;
 * approval is no longer required.
 */
export type ApprovedUserResult =
  | { ok: true; session: Session; user: SessionUser }
  | { ok: false; status: 401; error: string };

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
 * Require an authenticated Google user. Kept under its historical name so API
 * callers do not need to change; approval is not an access requirement.
 */
export async function approvedUser(): Promise<ApprovedUserResult> {
  const session = await auth();
  const user = session?.user as SessionUser | undefined;

  if (!user?.email) {
    return { ok: false, status: 401, error: 'Unauthorized' };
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
 * Require an authenticated ADMIN user. Admin capability remains restricted to
 * users explicitly marked as admins (see `npm run setup-admin`).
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
