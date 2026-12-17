import { describe, it, expect } from 'vitest';
import {
  MAX_UPLOAD_BYTES,
  REQUEST_BODY_LIMIT_BYTES,
  base64Length,
  fitsUploadLimit,
  formatMegabytes,
} from '@/lib/upload-limits';

describe('upload-limits', () => {
  it('computes base64 length with padding', () => {
    expect(base64Length(0)).toBe(0);
    expect(base64Length(1)).toBe(4);
    expect(base64Length(3)).toBe(4);
    expect(base64Length(4)).toBe(8);
  });

  it('keeps the encoded max upload under the request body limit', () => {
    expect(base64Length(MAX_UPLOAD_BYTES)).toBeLessThan(REQUEST_BODY_LIMIT_BYTES);
    expect(MAX_UPLOAD_BYTES).toBeGreaterThan(3_000_000);
  });

  it('checks the combined size of all files', () => {
    expect(fitsUploadLimit([MAX_UPLOAD_BYTES])).toBe(true);
    expect(fitsUploadLimit([MAX_UPLOAD_BYTES + 1])).toBe(false);
    expect(fitsUploadLimit([MAX_UPLOAD_BYTES / 2, MAX_UPLOAD_BYTES / 2 + 1])).toBe(false);
    expect(fitsUploadLimit([])).toBe(true);
  });

  it('formats megabytes with one decimal', () => {
    expect(formatMegabytes(3_350_000)).toBe('3.4 MB');
  });
});
