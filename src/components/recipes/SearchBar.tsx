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
  const [autoSelectTopResult, setAutoSelectTopResult] = useState(false);

  useEffect(() => {
    async function loadPreferences() {
      try {
        const response = await fetch('/api/user/search-preferences');
        const data = await response.json();
        if (data.success && data.data) {
          setAutoSelectTopResult(data.data.autoSelectTopResult ?? false);
        }
      } catch (error) {
        console.error('Failed to load search preferences:', error);
      }
    }
    loadPreferences();
  }, [showSettings]);

  const handleClear = () => {
    setQuery('');
    onClearSearch?.();
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!query.trim()) return;

    setIsSearching(true);

    try {
      const url = `/api/search?q=${encodeURIComponent(query.trim())}&limit=10`;
      const response = await fetch(url);
      const data = await response.json();

      if (!response.ok) {
        const errorMessage = data.error || 'Search failed. Please try again.';
        console.error('Search API error:', response.status, errorMessage);
        if (onSearchResults) {
          onSearchResults([], query.trim());
        }
        alert(`Search error: ${errorMessage}`);
        return;
      }

      if (data.success && data.data.results?.length > 0) {
        const topResult = data.data.results[0];

        if (autoSelectTopResult && topResult.slug) {
          router.push(`/recipes/${topResult.slug}`);
        } else if (onSearchResults) {
          onSearchResults(data.data.results, query.trim());
        } else {
          console.log('Search results:', data.data.results);
          alert(`Found ${data.data.results.length} recipes. Results display coming soon!`);
        }
      } else if (onSearchResults) {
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
            placeholder="Search recipes..."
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
