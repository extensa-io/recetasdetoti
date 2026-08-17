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

  const handleSearchResults = (results: SearchResult[], query: string) => {
    setSearchResults(results);
  };

  const handleClearSearch = () => {
    setSearchResults(null);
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
      <RecipeList recipes={searchResults} initialRecipes={initialRecipes} />
      {isAdmin && <AddRecipeButton />}
    </>
  );
}
