'use client';

import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { SearchBar } from './SearchBar';
import { RecipeList } from './RecipeList';
import { AddRecipeButton } from './AddRecipeButton';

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
}

export function RecipesView({ initialRecipes }: RecipesViewProps) {
  const { data: session } = useSession();
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null);
  const [weakResults, setWeakResults] = useState<SearchResult[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchId, setSearchId] = useState<string | null>(null);

  const handleSearchResults = (
    results: SearchResult[],
    weak: SearchResult[],
    query: string,
    id: string | null
  ) => {
    setSearchResults(results);
    setWeakResults(weak);
    setSearchQuery(query);
    setSearchId(id);
  };

  const handleClearSearch = () => {
    setSearchResults(null);
    setWeakResults([]);
    setSearchQuery('');
    setSearchId(null);
  };

  // Check if user is admin
  const isAdmin = (session?.user as any)?.authorization?.isAdmin === true;

  return (
    <>
      <SearchBar
        onSearchResults={handleSearchResults}
        onClearSearch={handleClearSearch}
        isSearchActive={searchResults !== null}
      />
      <RecipeList
        recipes={searchResults}
        weakRecipes={searchResults !== null ? weakResults : null}
        searchQuery={searchQuery}
        searchId={searchId}
        initialRecipes={initialRecipes}
      />
      {isAdmin && <AddRecipeButton />}
    </>
  );
}
