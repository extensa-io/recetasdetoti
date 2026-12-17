/**
 * Upload size limits for `POST /api/recipes/extract-from-image`.
 *
 * Files travel base64-encoded inside a JSON body, and Vercel rejects any
 * function request body over 4.5 MB with a plain-text 413
 * (`FUNCTION_PAYLOAD_TOO_LARGE`) before the handler runs. Base64 inflates bytes
 * by 4/3, so the usable raw file budget is about 3.3 MB — far below Anthropic's
 * own 32 MB PDF limit, which is why that number must not drive the UI.
 *
 * Shared by the form (to stop oversized uploads before sending) and the route
 * (so `next dev`, which has no body limit, behaves like production).
 */

/** Vercel's function request body limit, read conservatively as decimal MB. */
export const REQUEST_BODY_LIMIT_BYTES = 4_500_000;

/** Headroom for the JSON envelope (keys, quotes, media types). */
const JSON_ENVELOPE_BYTES = 16 * 1024;

/** Length of the base64 encoding of `bytes` raw bytes. */
export function base64Length(bytes: number): number {
  return Math.ceil(bytes / 3) * 4;
}

/** Largest combined raw file size whose base64 JSON body still fits. */
export const MAX_UPLOAD_BYTES =
  Math.floor((REQUEST_BODY_LIMIT_BYTES - JSON_ENVELOPE_BYTES) / 4) * 3;

/** Whether files with these raw sizes fit in a single extraction request. */
export function fitsUploadLimit(sizes: number[]): boolean {
  return sizes.reduce((sum, size) => sum + size, 0) <= MAX_UPLOAD_BYTES;
}

/** Human-readable size in MB with one decimal, e.g. `3.3 MB`. */
export function formatMegabytes(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export const UPLOAD_TOO_LARGE_MESSAGE =
  `Files are too large to upload. The combined size limit is ${formatMegabytes(MAX_UPLOAD_BYTES)}. ` +
  'Try a smaller or compressed PDF, fewer images, or paste the recipe text instead.';
