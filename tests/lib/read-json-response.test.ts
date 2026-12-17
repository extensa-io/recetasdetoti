import { describe, it, expect } from 'vitest';
import { readJsonResponse } from '@/lib/read-json-response';

const textResponse = (body: string, status: number) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain' } });

describe('readJsonResponse', () => {
  it('returns parsed JSON for success and API error responses', async () => {
    expect(await readJsonResponse(Response.json({ ok: 1 }))).toEqual({ ok: 1 });
    expect(await readJsonResponse(Response.json({ error: 'bad' }, { status: 400 }))).toEqual({ error: 'bad' });
  });

  it('turns a plain-text 413 into a readable size error', async () => {
    const res = textResponse('Request Entity Too Large\n\nFUNCTION_PAYLOAD_TOO_LARGE', 413);
    await expect(readJsonResponse(res)).rejects.toThrow(/too large to upload/i);
  });

  it('turns a plain-text 504 into a timeout error', async () => {
    await expect(readJsonResponse(textResponse('An error occurred', 504))).rejects.toThrow(/too long/i);
  });

  it('reports the status for other non-JSON bodies', async () => {
    await expect(readJsonResponse(textResponse('<html>', 502))).rejects.toThrow(/status 502/);
  });
});
