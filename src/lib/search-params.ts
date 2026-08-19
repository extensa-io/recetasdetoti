/**
 * Parsing and sanitising of the search-related URL parameters.
 *
 * Search state lives in the URL so a result view can be shared, reloaded, and
 * returned to from a recipe page. That makes these params untrusted input on
 * every render, so the whole surface is kept here: pure functions, no Next
 * imports, no I/O.
 */

/** Params as they arrive from a Next 15 page, or from a `URLSearchParams`. */
export type RawSearchParams =
  | Record<string, string | string[] | undefined>
  | URLSearchParams;

export interface ParsedSearchQuery {
  query: string;
  cuisine?: string;
  difficulty?: string;
  limit: number;
  /** Id of the logged search this view came from, when it looks like an id. */
  searchId?: string;
}

export const DEFAULT_SEARCH_LIMIT = 10;
export const MAX_SEARCH_LIMIT = 100;

/** Longest query we will act on. Anything longer is a mistake or an attack. */
export const MAX_QUERY_LENGTH = 200;

/** Longest filter value we will act on. */
const MAX_FILTER_LENGTH = 60;

/** Cap on the whole rebuilt context, so a link can't be inflated indefinitely. */
const MAX_CONTEXT_LENGTH = 400;

/**
 * The only keys that may travel from a result list to a recipe page and back.
 * An allowlist rather than a filter: unknown params are dropped, so nothing a
 * caller invents can reach the return link.
 */
const CONTEXT_KEYS = ['q', 'cuisine', 'difficulty', 's'] as const;

/**
 * Next gives `string[]` for a repeated param (`?q=a&q=b`). Take the first value
 * rather than stringifying, which would silently produce `"a,b"` and search for
 * something the user never typed.
 */
export function firstValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value ?? undefined;
}

function read(params: RawSearchParams, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  return firstValue(params[key]);
}

/**
 * Drop control characters. Written as a code-point filter rather than a regex
 * range: the ranges involved are easy to typo into something that also eats
 * spaces and punctuation, which would quietly rewrite every multi-word query.
 */
function stripControlChars(value: string): string {
  let out = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    const isC0 = code < 32;
    const isDelOrC1 = code >= 127 && code <= 159;
    if (!isC0 && !isDelOrC1) out += char;
  }
  return out;
}

/** Strip control characters, trim, drop empties, and cap length. */
function clean(value: string | undefined, maxLength: number): string | undefined {
  if (!value) return undefined;
  const trimmed = stripControlChars(value).trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLength);
}

/** A 24-character hex string, i.e. something that could be an ObjectId. */
function isIdLike(value: string | undefined): boolean {
  return typeof value === 'string' && /^[0-9a-fA-F]{24}$/.test(value);
}

/**
 * Read the search inputs out of a page's params. An absent or blank `q` yields
 * an empty `query`, which callers treat as "not searching" (browse mode).
 */
export function parseSearchQuery(params: RawSearchParams): ParsedSearchQuery {
  const rawLimit = parseInt(read(params, 'limit') ?? '', 10);
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(rawLimit, MAX_SEARCH_LIMIT)
      : DEFAULT_SEARCH_LIMIT;

  const searchId = clean(read(params, 's'), 24);

  return {
    query: clean(read(params, 'q'), MAX_QUERY_LENGTH) ?? '',
    cuisine: clean(read(params, 'cuisine'), MAX_FILTER_LENGTH),
    difficulty: clean(read(params, 'difficulty'), MAX_FILTER_LENGTH),
    limit,
    ...(isIdLike(searchId) ? { searchId } : {}),
  };
}

/**
 * The subset of params that describes "the result view the user came from",
 * rebuilt from an allowlist.
 *
 * Rebuilding rather than forwarding the original string is what makes an open
 * redirect structurally impossible: the result is only ever used as the query
 * portion of `/`, and it is assembled from keys and cleaned values we chose.
 */
export function pickSearchContext(params: RawSearchParams): URLSearchParams {
  const context = new URLSearchParams();
  const parsed = parseSearchQuery(params);

  // No query means there is no result view to describe, so there is no context
  // worth carrying — a bare `cuisine` cannot be returned to.
  if (!parsed.query) return context;

  for (const key of CONTEXT_KEYS) {
    const value =
      key === 'q'
        ? parsed.query
        : key === 'cuisine'
          ? parsed.cuisine
          : key === 'difficulty'
            ? parsed.difficulty
            : parsed.searchId;
    if (value) context.set(key, value);
  }

  if (context.toString().length > MAX_CONTEXT_LENGTH) {
    const trimmed = new URLSearchParams();
    trimmed.set('q', parsed.query);
    return trimmed;
  }

  return context;
}

/** True when this context describes an active search. */
export function hasSearchContext(context: URLSearchParams): boolean {
  return context.has('q');
}

/**
 * Link to a recipe, carrying the result view it was opened from so the recipe
 * page can offer a way back to it.
 */
export function buildRecipeHref(slug: string, context?: URLSearchParams): string {
  const qs = context?.toString() ?? '';
  return qs ? `/recipes/${slug}?${qs}` : `/recipes/${slug}`;
}

/** Link back to a result view (or the browse list when there is no context). */
export function buildResultsHref(context?: URLSearchParams): string {
  const qs = context?.toString() ?? '';
  return qs ? `/?${qs}` : '/';
}
