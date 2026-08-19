'use client';

import { useSession } from 'next-auth/react';
import { SearchBar } from './SearchBar';
import { RecipeList } from './RecipeList';
import { AddRecipeButton } from './AddRecipeButton';
import styles from './RecipesView.module.css';

interface SearchResult {
  _id: string;
  slug: string;
  title: string;
  difficulty?: string;
  cuisine?: string;
  score?: number;
}

interface RecipesViewProps {
  /** The browse list, queried on the server by the home page. */
  initialRecipes: SearchResult[];
  /** Recipe ids the user has opened, most recent first. */
  recentRecipeIds?: string[];
  /**
   * Strong search results, or `null` when the URL carries no query. Search state
   * lives in the URL and is rendered on the server, so this component holds none
   * of it — that is what lets a result view be shared, reloaded, and returned to
   * from a recipe page.
   */
  results?: SearchResult[] | null;
  weakResults?: SearchResult[];
  searchQuery?: string;
  searchId?: string | null;
  /** The current search as a query string, for links back to this view. */
  searchContext?: string;
  searchError?: string | null;
}

export function RecipesView({
  initialRecipes,
  recentRecipeIds,
  results = null,
  weakResults = [],
  searchQuery = '',
  searchId = null,
  searchContext = '',
  searchError = null,
}: RecipesViewProps) {
  const { data: session } = useSession();

  // Check if user is admin
  const isAdmin = (session?.user as any)?.authorization?.isAdmin === true;

  const isSearchActive = results !== null;

  return (
    <>
      <SearchBar isSearchActive={isSearchActive} initialQuery={searchQuery} />
      {searchError ? (
        <p role="alert" className={styles.searchError}>
          {searchError}
        </p>
      ) : (
        <RecipeList
          recipes={results}
          weakRecipes={isSearchActive ? weakResults : null}
          searchQuery={searchQuery}
          searchId={searchId}
          searchContext={searchContext}
          initialRecipes={isSearchActive ? undefined : initialRecipes}
          recentRecipeIds={recentRecipeIds}
        />
      )}
      {isAdmin && <AddRecipeButton />}
    </>
  );
}
