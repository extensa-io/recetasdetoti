import { UPLOAD_TOO_LARGE_MESSAGE } from '@/lib/upload-limits';

/**
 * Parse a `fetch` response as JSON without crashing on non-JSON bodies.
 *
 * Platform errors (Vercel's 413 `FUNCTION_PAYLOAD_TOO_LARGE`, 504 timeouts,
 * HTML error pages) arrive as plain text, so `response.json()` throws an opaque
 * "JSON.parse: unexpected character" error. This turns those into a readable
 * message instead. JSON bodies are returned as-is, error statuses included, so
 * callers keep reading `data.error` from the API's own error responses.
 */
export async function readJsonResponse<T = any>(response: Response): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    if (response.status === 413) {
      throw new Error(UPLOAD_TOO_LARGE_MESSAGE);
    }
    if (response.status === 504) {
      throw new Error('The server took too long to respond. Please try again.');
    }
    throw new Error(`Unexpected response from the server (status ${response.status}). Please try again.`);
  }
}
