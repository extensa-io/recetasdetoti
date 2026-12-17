import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockAuth = vi.hoisted(() => vi.fn());
const mockCreate = vi.hoisted(() => vi.fn());

vi.mock('@/auth', () => ({ auth: mockAuth }));
vi.mock('@/lib/anthropic', () => ({ anthropic: { messages: { create: mockCreate } } }));

import { POST } from '@/app/api/recipes/extract-from-image/route';
import { REQUEST_BODY_LIMIT_BYTES } from '@/lib/upload-limits';

const adminSession = {
  user: { id: 'u-extract', email: 'a@b.com', authorization: { isApproved: true, isAdmin: true } },
};

const makeRequest = (body: string, headers: Record<string, string> = {}) =>
  new NextRequest('http://localhost/api/recipes/extract-from-image', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });

describe('POST /api/recipes/extract-from-image', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(adminSession);
  });

  it('rejects bodies over the platform limit with a JSON 413', async () => {
    // Requests need not carry `content-length`, so the route also measures the
    // encoded payload. Send a real oversized body without the header.
    const big = 'a'.repeat(REQUEST_BODY_LIMIT_BYTES + 1);
    const res = await POST(
      makeRequest(JSON.stringify({ pdf: { data: big, mediaType: 'application/pdf' } }))
    );
    expect(res.status).toBe(413);
    const data = await res.json();
    expect(data.success).toBe(false);
    expect(data.error).toMatch(/too large/i);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('rejects early on an oversized content-length header', async () => {
    const req = makeRequest('{}');
    req.headers.set('content-length', String(REQUEST_BODY_LIMIT_BYTES + 1));
    const res = await POST(req);
    expect(res.status).toBe(413);
  });

  it('returns a JSON 400 for a malformed body', async () => {
    const res = await POST(makeRequest('not json'));
    expect(res.status).toBe(400);
    expect((await res.json()).success).toBe(false);
  });

  it('extracts text from a PDF within the limit', async () => {
    mockCreate.mockResolvedValue({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Tortilla\n4 eggs' }] });
    const res = await POST(
      makeRequest(JSON.stringify({ pdf: { data: 'JVBERi0=', mediaType: 'application/pdf' } }))
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.data).toMatchObject({ extractedText: 'Tortilla\n4 eggs', source: 'pdf' });
  });
});
