import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockAuth = vi.hoisted(() => vi.fn());

vi.mock('@/auth', () => ({ auth: mockAuth }));

import { approvedUser, requireApproved, isDenied, readJsonBody } from '@/lib/api-guard';

const approved = {
  user: {
    id: '507f1f77bcf86cd799439011',
    email: 'cook@example.com',
    authorization: { isApproved: true, isAdmin: false },
  },
};

// ── tests ──────────────────────────────────────────────────────────────────────

describe('approvedUser', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns the user for an approved session', async () => {
    mockAuth.mockResolvedValue(approved);
    const result = await approvedUser();
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.user.email).toBe('cook@example.com');
  });

  it('rejects a missing session with 401', async () => {
    mockAuth.mockResolvedValue(null);
    expect(await approvedUser()).toMatchObject({ ok: false, status: 401 });
  });

  it('rejects a session with no email with 401', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'x' } });
    expect(await approvedUser()).toMatchObject({ ok: false, status: 401 });
  });

  it('allows an authenticated user regardless of legacy approval state', async () => {
    mockAuth.mockResolvedValue({
      user: { id: 'x', email: 'new@example.com', authorization: { isApproved: false, isAdmin: false } },
    });
    const result = await approvedUser();
    expect(result.ok).toBe(true);
  });

  it('allows authenticated users without a legacy authorization block', async () => {
    mockAuth.mockResolvedValue({ user: { id: 'x', email: 'new@example.com' } });
    expect((await approvedUser()).ok).toBe(true);
  });
});

describe('requireApproved', () => {
  beforeEach(() => vi.clearAllMocks());

  it('passes an approved user through', async () => {
    mockAuth.mockResolvedValue(approved);
    const gate = await requireApproved();
    expect(isDenied(gate)).toBe(false);
  });

  it('maps missing authentication onto a 401 HTTP response', async () => {
    mockAuth.mockResolvedValue(null);
    const gate = await requireApproved();
    expect(isDenied(gate)).toBe(true);
    if (isDenied(gate)) {
      expect(gate.response.status).toBe(401);
      expect(await gate.response.json()).toEqual({ success: false, error: 'Unauthorized' });
    }
  });

  it('allows an authenticated user with a false legacy approval flag', async () => {
    mockAuth.mockResolvedValue({
      user: { id: 'x', email: 'new@example.com', authorization: { isApproved: false, isAdmin: false } },
    });
    const gate = await requireApproved();
    expect(isDenied(gate)).toBe(false);
  });
});

describe('readJsonBody', () => {
  const post = (body: string) =>
    new Request('http://localhost/api/x', { method: 'POST', body });

  it('returns the parsed object', async () => {
    const result = await readJsonBody<{ slug: string }>(post('{"slug":"pargo_rojo"}'));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.body.slug).toBe('pargo_rojo');
  });

  // A malformed body is a client error; it used to surface as a 500 on the
  // routes that did not guard `request.json()`.
  it('answers 400 for malformed JSON rather than throwing', async () => {
    const result = await readJsonBody(post('{not json'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(400);
      expect(await result.response.json()).toEqual({
        success: false,
        error: 'Invalid JSON body',
      });
    }
  });

  it.each(['null', '"a string"', '42'])('answers 400 for a non-object body (%s)', async (body) => {
    const result = await readJsonBody(post(body));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(400);
  });
});
