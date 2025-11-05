'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { SearchSettings } from './SearchSettings';
import styles from './SearchBar.module.css';

interface SearchBarProps {
  onSearchResults?: (results: any[], query: string) => void;
  onClearSearch?: () => void;
  isSearchActive?: boolean;
}

export function SearchBar({ onSearchResults, onClearSearch, isSearchActive = false }: SearchBarProps = {}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [searchPreferences, setSearchPreferences] = useState({
    searchType: 'fulltext' as 'fulltext' | 'semantic',
    autoSelectTopResult: false,
  });

  // Load search preferences
  useEffect(() => {
    async function loadPreferences() {
      try {
        const response = await fetch('/api/user/search-preferences');
        const data = await response.json();

        if (data.success && data.data) {
          setSearchPreferences(data.data);
        }
      } catch (error) {
        console.error('Failed to load search preferences:', error);
      }
    }

    loadPreferences();
  }, [showSettings]); // Reload when settings modal closes

  const handleClear = () => {
    setQuery('');
    onClearSearch?.();
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!query.trim()) return;

    setIsSearching(true);

    try {
      const endpoint =
        searchPreferences.searchType === 'semantic'
          ? '/api/search/semantic'
          : '/api/search/fulltext';

      const url = `${endpoint}?q=${encodeURIComponent(query.trim())}&limit=10`;
      const response = await fetch(url);
      const data = await response.json();

      if (data.success && data.data.results?.length > 0) {
        const topResult = data.data.results[0];

        if (searchPreferences.autoSelectTopResult && topResult.slug) {
          // Auto-open top result
          router.push(`/recipes/${topResult.slug}`);
        } else if (onSearchResults) {
          // Pass results to parent component
          onSearchResults(data.data.results, query.trim());
        } else {
          // Fallback if no handler provided
          console.log('Search results:', data.data.results);
          alert(`Found ${data.data.results.length} recipes. Results display coming soon!`);
        }
      } else if (onSearchResults) {
        // Show empty results
        onSearchResults([], query.trim());
      } else {
        alert('No recipes found. Try a different search term.');
      }
    } catch (error) {
      console.error('Search error:', error);
      alert('Search failed. Please try again.');
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <>
      <div className={styles.searchContainer}>
        <form onSubmit={handleSearch} className={styles.searchWrapper}>
          <svg
            className={styles.searchIcon}
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
          <input
            type="text"
            className={styles.searchInput}
            placeholder={`Search recipes (${searchPreferences.searchType === 'semantic' ? 'AI' : 'Text'} search)...`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={isSearching}
          />
          {isSearchActive && (
            <button
              type="button"
              onClick={handleClear}
              className={styles.clearButton}
              title="Clear search"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className={styles.settingsButton}
            title="Search Settings"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
          </button>
        </form>
      </div>

      <SearchSettings isOpen={showSettings} onClose={() => setShowSettings(false)} />
    </>
  );
}
