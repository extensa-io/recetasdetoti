'use client';

import { useState } from 'react';
import { SearchBar } from './SearchBar';
import { RecipeList } from './RecipeList';

interface SearchResult {
  _id: string;
  slug: string;
  title: string;
  difficulty?: string;
  cuisine?: string;
  score?: number;
}

export function RecipesView() {
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null);

  const handleSearchResults = (results: SearchResult[], query: string) => {
    setSearchResults(results);
  };

  const handleClearSearch = () => {
    setSearchResults(null);
  };

  return (
    <>
      <SearchBar
        onSearchResults={handleSearchResults}
        onClearSearch={handleClearSearch}
        isSearchActive={searchResults !== null}
      />
      <RecipeList recipes={searchResults} />
    </>
  );
}
