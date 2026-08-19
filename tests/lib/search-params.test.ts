import { describe, it, expect } from 'vitest';
import {
  firstValue,
  parseSearchQuery,
  pickSearchContext,
  hasSearchContext,
  buildRecipeHref,
  buildResultsHref,
  DEFAULT_SEARCH_LIMIT,
  MAX_SEARCH_LIMIT,
  MAX_QUERY_LENGTH,
} from '@/lib/search-params';

const OID = 'a'.repeat(24);

describe('firstValue', () => {
  it('takes the first value of a repeated param rather than joining them', () => {
    expect(firstValue(['pargo', 'carbonara'])).toBe('pargo');
  });

  it('passes a single value through', () => {
    expect(firstValue('pargo')).toBe('pargo');
  });

  it('maps absent to undefined', () => {
    expect(firstValue(undefined)).toBeUndefined();
  });
});

describe('parseSearchQuery', () => {
  it('preserves spaces in a multi-word query', () => {
    // Regression: a control-character strip written as a regex range once ate
    // spaces, turning "chicken parm" into "chickenparm".
    expect(parseSearchQuery({ q: 'chicken parm' }).query).toBe('chicken parm');
  });

  it('preserves punctuation and accents', () => {
    expect(parseSearchQuery({ q: "champiñones al ajillo (rápido)" }).query).toBe(
      "champiñones al ajillo (rápido)"
    );
  });

  it('reads from a URLSearchParams as well as a plain object', () => {
    const sp = new URLSearchParams({ q: 'pargo', cuisine: 'peruvian' });
    expect(parseSearchQuery(sp)).toMatchObject({ query: 'pargo', cuisine: 'peruvian' });
  });

  it('takes the first value when a param repeats', () => {
    expect(parseSearchQuery({ q: ['pargo', 'carbonara'] }).query).toBe('pargo');
  });

  it('treats an absent query as browse mode', () => {
    expect(parseSearchQuery({}).query).toBe('');
  });

  it('treats a whitespace-only query as browse mode', () => {
    expect(parseSearchQuery({ q: '   ' }).query).toBe('');
  });

  it('strips control characters, including newline injection', () => {
    expect(parseSearchQuery({ q: 'pargo\nSet-Cookie: x=1' }).query).toBe(
      'pargoSet-Cookie: x=1'
    );
  });

  it('caps an oversized query', () => {
    const parsed = parseSearchQuery({ q: 'x'.repeat(5000) });
    expect(parsed.query).toHaveLength(MAX_QUERY_LENGTH);
  });

  it('defaults the limit when absent or unparseable', () => {
    expect(parseSearchQuery({}).limit).toBe(DEFAULT_SEARCH_LIMIT);
    expect(parseSearchQuery({ limit: 'lots' }).limit).toBe(DEFAULT_SEARCH_LIMIT);
    expect(parseSearchQuery({ limit: '0' }).limit).toBe(DEFAULT_SEARCH_LIMIT);
    expect(parseSearchQuery({ limit: '-5' }).limit).toBe(DEFAULT_SEARCH_LIMIT);
  });

  it('clamps an oversized limit', () => {
    expect(parseSearchQuery({ limit: '9999' }).limit).toBe(MAX_SEARCH_LIMIT);
  });

  it('honours a valid limit', () => {
    expect(parseSearchQuery({ limit: '25' }).limit).toBe(25);
  });

  it('keeps a searchId that looks like an ObjectId', () => {
    expect(parseSearchQuery({ q: 'pargo', s: OID }).searchId).toBe(OID);
  });

  it('drops a searchId that is not a 24-char hex string', () => {
    expect(parseSearchQuery({ q: 'pargo', s: 'not-an-id' }).searchId).toBeUndefined();
    expect(parseSearchQuery({ q: 'pargo', s: 'z'.repeat(24) }).searchId).toBeUndefined();
  });
});

describe('pickSearchContext', () => {
  it('carries the allowlisted keys', () => {
    const ctx = pickSearchContext({
      q: 'pargo',
      cuisine: 'peruvian',
      difficulty: 'easy',
      s: OID,
    });
    expect(ctx.get('q')).toBe('pargo');
    expect(ctx.get('cuisine')).toBe('peruvian');
    expect(ctx.get('difficulty')).toBe('easy');
    expect(ctx.get('s')).toBe(OID);
  });

  it('drops keys that are not on the allowlist', () => {
    const ctx = pickSearchContext({ q: 'pargo', callbackUrl: 'https://evil.com', admin: '1' });
    expect(ctx.has('callbackUrl')).toBe(false);
    expect(ctx.has('admin')).toBe(false);
  });

  it('is empty without a query, so a bare filter carries no context', () => {
    expect(pickSearchContext({ cuisine: 'peruvian' }).toString()).toBe('');
  });

  it('reduces an absolute URL to a value on a relative path', () => {
    const href = buildResultsHref(pickSearchContext({ q: 'https://evil.com/x' }));
    expect(href.startsWith('/?')).toBe(true);
    expect(href).not.toContain('//evil.com/x');
  });

  it('reduces a protocol-relative URL to a value on a relative path', () => {
    const href = buildResultsHref(pickSearchContext({ q: '//evil.com' }));
    expect(href.startsWith('/?')).toBe(true);
  });

  it('falls back to the query alone when the context grows too long', () => {
    const ctx = pickSearchContext({
      q: 'pargo',
      cuisine: 'c'.repeat(60),
      difficulty: 'd'.repeat(60),
      s: OID,
    });
    expect(ctx.get('q')).toBe('pargo');
  });
});

describe('hasSearchContext', () => {
  it('is true for a context with a query', () => {
    expect(hasSearchContext(pickSearchContext({ q: 'pargo' }))).toBe(true);
  });

  it('is false for an empty context', () => {
    expect(hasSearchContext(new URLSearchParams())).toBe(false);
  });
});

describe('href builders', () => {
  it('round-trips a context through a recipe link and back', () => {
    const ctx = pickSearchContext({ q: 'chicken parm', cuisine: 'italian', s: OID });
    const recipeHref = buildRecipeHref('chicken_parm', ctx);
    expect(recipeHref.startsWith('/recipes/chicken_parm?')).toBe(true);

    const returned = pickSearchContext(new URLSearchParams(recipeHref.split('?')[1]));
    expect(buildResultsHref(returned)).toBe(`/?${ctx.toString()}`);
    expect(parseSearchQuery(returned).query).toBe('chicken parm');
  });

  it('links plainly when there is no context', () => {
    expect(buildRecipeHref('pargo_rojo')).toBe('/recipes/pargo_rojo');
    expect(buildRecipeHref('pargo_rojo', new URLSearchParams())).toBe('/recipes/pargo_rojo');
    expect(buildResultsHref()).toBe('/');
    expect(buildResultsHref(new URLSearchParams())).toBe('/');
  });
});
