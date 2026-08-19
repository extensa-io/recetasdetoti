import { ObjectId } from 'mongodb';
import { rateLimit } from '@/lib/rate-limit';
import { logSearch, recordSearchClick } from '@/server/models/search-log.model';
import { getUserCollection } from '@/server/models/user.model';
import {
  runSearch,
  classifySearchError,
  type SearchUnavailableCode,
} from '@/server/services/search.service';

/**
 * What a search submission decided, as a plain value.
 *
 * The Server Action that calls this only redirects. Keeping the decision
 * separate from the redirect is not stylistic: `redirect()` works by throwing,
 * so any `try` around a search that also contained the redirect would swallow it
 * and the form would appear to do nothing. All the fallible work happens here
 * and returns; the action branches on the result at its top level.
 */
export type SearchSubmission =
  | { kind: 'browse' }
  | { kind: 'results'; context: URLSearchParams }
  | { kind: 'recipe'; slug: string; context: URLSearchParams }
  | { kind: 'rate-limited'; context: URLSearchParams }
  | { kind: 'unavailable'; code: SearchUnavailableCode; context: URLSearchParams };

export interface SubmitSearchInput {
  query: string;
  cuisine?: string;
  difficulty?: string;
  limit?: number;
  userId: string;
  userEmail: string;
}

function buildContext(
  input: SubmitSearchInput,
  searchId?: string | null
): URLSearchParams {
  const context = new URLSearchParams();
  context.set('q', input.query);
  if (input.cuisine) context.set('cuisine', input.cuisine);
  if (input.difficulty) context.set('difficulty', input.difficulty);
  if (searchId) context.set('s', searchId);
  return context;
}

async function autoSelectEnabled(email: string): Promise<boolean> {
  try {
    const users = await getUserCollection();
    const user = await users.findOne({ email }, { projection: { searchPreferences: 1 } });
    return user?.searchPreferences?.autoSelectTopResult === true;
  } catch (error) {
    // A preference lookup must never cost the user their search results.
    console.error('Failed to read search preferences:', error);
    return false;
  }
}

/**
 * Run a user-initiated search: rate limit, execute, log it, and decide where the
 * user lands. This is the only path that writes a `searchlogs` document —
 * rendering a result view never does.
 */
export async function submitSearch(input: SubmitSearchInput): Promise<SearchSubmission> {
  const query = input.query.trim();
  if (!query) return { kind: 'browse' };

  const context = buildContext(input);

  // 30 searches per minute per user: each one can embed via Voyage and rerank.
  if (!rateLimit(`search:${input.userId}`, 30, 60 * 1000).allowed) {
    return { kind: 'rate-limited', context };
  }

  let searched;
  try {
    searched = await runSearch({
      query,
      cuisine: input.cuisine,
      difficulty: input.difficulty,
      limit: input.limit,
    });
  } catch (error) {
    const unavailable = classifySearchError(error);
    if (unavailable) return { kind: 'unavailable', code: unavailable.code, context };
    throw error;
  }

  const { results, strong, reranked, responseTime } = searched;

  // Guard the id: an unparseable session id must degrade logging, not throw.
  const userId = ObjectId.isValid(input.userId) ? new ObjectId(input.userId) : undefined;

  const searchId = await logSearch({
    ...(userId ? { userId } : {}),
    query,
    searchType: 'hybrid',
    resultsCount: results.length,
    reranked,
    strongCount: strong.length,
    responseTime,
    ...(input.cuisine || input.difficulty
      ? { filters: { cuisine: input.cuisine, difficulty: input.difficulty } }
      : {}),
    results: results.map((r, index) => ({
      recipeId: r._id,
      slug: r.slug,
      position: index + 1,
      score: r.score,
      strong: r.strong,
    })),
  });

  const withId = buildContext(input, searchId?.toString());

  // Auto-open the top result, but only when a cross-encoder actually judged it.
  // Without `$rerank` every result comes back strong, so this would otherwise
  // jump to an arbitrary fusion hit.
  const top = strong[0];
  if (reranked && top?.slug && (await autoSelectEnabled(input.userEmail))) {
    if (searchId) {
      // Recorded here rather than from the browser: auto-navigation is still a
      // choice of result, and doing it server-side removes the `keepalive` race
      // where the request was cancelled by the navigation it triggered.
      await recordSearchClick(searchId, { recipeId: top._id, position: 1 }, userId);
    }
    return { kind: 'recipe', slug: top.slug, context: withId };
  }

  return { kind: 'results', context: withId };
}
