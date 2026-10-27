export const dynamic = 'force-dynamic';

import { ObjectId } from 'mongodb';
import { auth } from '@/auth';
import { SignInButton } from '@/components/auth/SignInButton';
import { RecipesView } from '@/components/recipes/RecipesView';
import { listRecipes } from '@/server/models/recipe.model';
import { getRecentlyViewedIds } from '@/server/models/user.model';
import {
  runSearch,
  rehydrateSearch,
  serializeResults,
  classifySearchError,
  unavailableMessage,
  type SerializedResult,
} from '@/server/services/search.service';
import { parseSearchQuery, pickSearchContext, firstValue } from '@/lib/search-params';
import styles from './page.module.css';

interface HomeProps {
  // Next 15: a Promise, and values may be arrays for repeated params.
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function Home({ searchParams }: HomeProps) {
  const session = await auth();

  // Signed-out visitors get a bare landing page: mark, name, one line of
  // description, and the Google button. No nav bar, since the only action
  // available is signing in.
  if (!session) {
    return (
      <main className={styles.main}>
        <div className={styles.hero}>
          <div className={styles.heroContent}>
            <img src="/icon-192.png" alt="" className={styles.heroMark} />
            <h1 className={styles.heroTitle}>Las Recetas de Toti</h1>
            <p className={styles.heroSubtitle}>
              A private family recipe collection, with search and a cooking assistant.
            </p>
            <p className={styles.heroTagline}>Lo mío es el fútbol y la buena mesa.</p>
            <div className={styles.heroAction}>
              <SignInButton expectedAuthenticated={false} />
            </div>
            <p className={styles.heroNote}>Invite only. New accounts need approval.</p>
          </div>
        </div>
      </main>
    );
  }

  const params = await searchParams;
  const { query, cuisine, difficulty, limit, searchId } = parseSearchQuery(params);
  const context = pickSearchContext(params);
  const isSearching = query.length > 0;

  // The action reports a refused search by redirecting here with a marker. The
  // render must honour it rather than searching anyway, or the rate limit would
  // be trivially bypassed by following the redirect it just issued.
  const refused = firstValue(params.limited)
    ? 'Too many searches. Please slow down.'
    : firstValue(params.unavailable)
      ? unavailableMessage(firstValue(params.unavailable))
      : null;

  let results: SerializedResult[] | null = refused && isSearching ? [] : null;
  let weakResults: SerializedResult[] = [];
  let searchError: string | null = refused;

  if (isSearching && !refused) {
    const userId =
      session.user && ObjectId.isValid((session.user as any).id)
        ? new ObjectId((session.user as any).id)
        : undefined;

    // Prefer replaying the ranking that was logged for this search over running
    // the pipeline again. Rendering a result view must never write a log, so a
    // reload or a back-navigation costs one indexed read, not a paid search.
    const replayed = searchId ? await rehydrateSearch({ searchId, userId }) : null;

    if (replayed) {
      results = replayed.strong;
      weakResults = replayed.weak;
    } else {
      try {
        const searched = await runSearch({ query, cuisine, difficulty, limit });
        results = serializeResults(searched.strong);
        weakResults = serializeResults(searched.weak);
      } catch (error) {
        // Render the problem rather than throwing: an uncaught error here hits
        // error.tsx and takes the whole page, navigation included, with it.
        const unavailable = classifySearchError(error);
        searchError = unavailable
          ? unavailable.message
          : 'Search failed. Please try again.';
        if (!unavailable) console.error('Search render error:', error);
        results = [];
      }
    }
  }

  // Skip both browse queries while searching: neither the full list nor the
  // recently-opened band is rendered in that state.
  const [recipes, recentIds] = isSearching
    ? [[], []]
    : await Promise.all([
        listRecipes(),
        session.user?.email ? getRecentlyViewedIds(session.user.email) : Promise.resolve([]),
      ]);

  return (
    <main className={styles.main}>
      {/* Navigation Bar */}
      <nav className={styles.nav}>
        <div className={styles.navContainer}>
          <h2 className={styles.navTitle}>Las Recetas de Toti</h2>
          <SignInButton expectedAuthenticated />
        </div>
      </nav>

      <div className={styles.recipesView}>
        <div className={styles.recipesContainer}>
          <h1 className={styles.recipesTitle}>Recipes</h1>
          <RecipesView
            initialRecipes={recipes}
            recentRecipeIds={recentIds}
            results={results}
            weakResults={weakResults}
            searchQuery={query}
            searchId={searchId ?? null}
            searchContext={context.toString()}
            searchError={searchError}
          />
        </div>
      </div>
    </main>
  );
}
