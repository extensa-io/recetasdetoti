'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useCookingSession } from './CookingSessionProvider';
import { buildRecipeHref } from '@/lib/search-params';
import styles from './RecipeList.module.css';

interface Recipe {
  _id: string;
  slug: string;
  title: string;
  difficulty?: string;
  cuisine?: string;
  score?: number;
}

interface RecipeListProps {
  /** Search results. `null`/absent means "not searching", i.e. browse mode. */
  recipes?: Recipe[] | null;
  /**
   * Results that did not clear the relevance threshold. Rendered in a demoted
   * "possibly related" section so weak matches are never presented as answers.
   */
  weakRecipes?: Recipe[] | null;
  /** The search term, for the no-strong-matches message. */
  searchQuery?: string;
  /**
   * Id of the logged search these results came from. When present, clicking a
   * result reports it so relevance can be measured from real behaviour.
   */
  searchId?: string | null;
  /**
   * The browse list, rendered on the server. When present the list paints with
   * the first response and never fetches, so it survives client JS failing.
   */
  initialRecipes?: Recipe[];
  /**
   * Recipe ids the user has opened, most recent first, capped server-side. Used
   * only in browse mode: search results are relevance-ranked and must not be
   * reordered by viewing history.
   */
  recentRecipeIds?: string[];
  /**
   * The current search as a query string. Threaded onto every recipe link so the
   * recipe page can offer a way back to the result view it was opened from.
   */
  searchContext?: string;
}

export function RecipeList({
  recipes: providedRecipes,
  weakRecipes,
  searchQuery,
  searchId,
  initialRecipes,
  recentRecipeIds,
  searchContext,
}: RecipeListProps = {}) {
  const [fetchedRecipes, setFetchedRecipes] = useState<Recipe[]>(initialRecipes ?? []);
  const [loading, setLoading] = useState(initialRecipes === undefined);
  const [error, setError] = useState<string | null>(null);
  const { sessions } = useCookingSession();

  // When a search is active we render its results verbatim (relevance-ranked);
  // for the full browse list we pin active cooking-session recipes to the top.
  const isSearchActive = providedRecipes !== null && providedRecipes !== undefined;

  // Use provided recipes if available, otherwise use fetched recipes
  const recipes = isSearchActive ? providedRecipes : fetchedRecipes;

  const sessionOrder = new Map(sessions.map((s, i) => [s.slug, i]));
  const displayRecipes = isSearchActive
    ? recipes
    : [...recipes].sort((a, b) => {
        const ai = sessionOrder.has(a.slug) ? sessionOrder.get(a.slug)! : Infinity;
        const bi = sessionOrder.has(b.slug) ? sessionOrder.get(b.slug)! : Infinity;
        return ai - bi;
      });

  // Browse mode splits into a "recently opened" band and everything else. A
  // recipe appears in exactly one of the two, so the band never duplicates the
  // full list below it.
  const byId = new Map(displayRecipes.map((r) => [r._id, r]));
  const recentRecipes =
    isSearchActive || !recentRecipeIds
      ? []
      : (recentRecipeIds.map((id) => byId.get(id)).filter(Boolean) as Recipe[]);
  const recentIdSet = new Set(recentRecipes.map((r) => r._id));
  const restRecipes = recentIdSet.size
    ? displayRecipes.filter((r) => !recentIdSet.has(r._id))
    : displayRecipes;

  useEffect(() => {
    // Server-rendered browse list: already have the data, nothing to fetch.
    if (initialRecipes !== undefined) {
      setLoading(false);
      return;
    }

    // Only fetch if no recipes are provided
    if (providedRecipes === null || providedRecipes === undefined) {
      async function fetchRecipes() {
        try {
          const response = await fetch('/api/recipes');
          const data = await response.json();

          if (data.success) {
            setFetchedRecipes(data.data);
          } else {
            setError(data.error || 'Failed to load recipes');
          }
        } catch (err) {
          setError('Failed to load recipes');
          console.error('Error fetching recipes:', err);
        } finally {
          setLoading(false);
        }
      }

      fetchRecipes();
    } else {
      setLoading(false);
    }
  }, [providedRecipes, initialRecipes]);

  if (loading) {
    return (
      <div className={styles.loading}>
        <div className={styles.spinner}></div>
        <p>Loading recipes...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.error}>
        <p>{error}</p>
      </div>
    );
  }

  const weak = weakRecipes ?? [];

  if (recipes.length === 0 && weak.length === 0) {
    return (
      <div className={styles.empty}>
        <p>
          {isSearchActive
            ? `No recipes found for "${searchQuery}".`
            : 'No recipes found. Import some recipes to get started!'}
        </p>
      </div>
    );
  }

  /**
   * Report which result was chosen, then let navigation proceed. `keepalive` is
   * required: without it the browser cancels the request as the page unloads.
   * Failures are swallowed — analytics must never block opening a recipe.
   */
  const reportClick = (recipeId: string, position: number) => {
    if (!searchId) return;
    try {
      fetch('/api/search/click', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ searchId, recipeId, position }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      /* ignore */
    }
  };

  const context = searchContext ? new URLSearchParams(searchContext) : undefined;

  // Positions are numbered across the strong list and then the weak list, so a
  // click on a demoted result is distinguishable from a click on a confident one.
  const renderItems = (items: Recipe[], positionOffset = 0) =>
    items.map((recipe, index) => {
      const inSession = sessionOrder.has(recipe.slug);
      return (
        <li
          key={recipe._id}
          className={`${styles.listItem} ${inSession ? styles.cooking : ''}`}
        >
          <Link
            href={buildRecipeHref(recipe.slug, context)}
            className={styles.link}
            onClick={() => reportClick(recipe._id, positionOffset + index + 1)}
          >
            <span className={styles.title}>{recipe.title}</span>
            {inSession && <span className={styles.cookingBadge}>cooking</span>}
            {recipe.cuisine && <span className={styles.cuisine}>{recipe.cuisine}</span>}
          </Link>
        </li>
      );
    });

  return (
    <div className={styles.recipeList}>
      {recentRecipes.length > 0 && (
        <>
          <p className={styles.recentHeading}>Recently opened</p>
          <ul className={styles.list}>{renderItems(recentRecipes)}</ul>
          <hr className={styles.separator} />
        </>
      )}

      {restRecipes.length > 0 && (
        <ul className={styles.list}>{renderItems(restRecipes, recentRecipes.length)}</ul>
      )}

      {weak.length > 0 && (
        <>
          <p className={styles.weakHeading}>
            {recipes.length === 0
              ? `No strong matches for "${searchQuery}". Possibly related:`
              : 'Possibly related'}
          </p>
          <ul className={`${styles.list} ${styles.weakList}`}>
            {renderItems(weak, recipes.length)}
          </ul>
        </>
      )}
    </div>
  );
}
