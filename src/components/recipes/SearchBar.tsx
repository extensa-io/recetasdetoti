'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { SearchSettings } from './SearchSettings';
import styles from './SearchBar.module.css';

interface Suggestion {
  _id: string;
  slug: string;
  title: string;
  cuisine?: string;
}

/** Long enough to avoid a request per keystroke, short enough to feel live. */
const SUGGEST_DEBOUNCE_MS = 140;
const SUGGEST_MIN_CHARS = 2;

interface SearchBarProps {
  onSearchResults?: (
    results: any[],
    weakResults: any[],
    query: string,
    searchId: string | null
  ) => void;
  onClearSearch?: () => void;
  isSearchActive?: boolean;
}

export function SearchBar({ onSearchResults, onClearSearch, isSearchActive = false }: SearchBarProps = {}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [autoSelectTopResult, setAutoSelectTopResult] = useState(false);

  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  /** Index into `suggestions` for keyboard navigation; -1 means nothing active. */
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  /**
   * Guards against out-of-order responses: a slow request for "par" must not
   * overwrite the suggestions for "pargo" typed after it.
   */
  const requestSeq = useRef(0);
  /** Set while selecting a suggestion, so the debounce effect does not refetch. */
  const suppressFetch = useRef(false);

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

  // Debounced suggestion fetch.
  useEffect(() => {
    if (suppressFetch.current) {
      suppressFetch.current = false;
      return;
    }

    const term = query.trim();
    if (term.length < SUGGEST_MIN_CHARS) {
      setSuggestions([]);
      setShowSuggestions(false);
      setActiveIndex(-1);
      return;
    }

    const seq = ++requestSeq.current;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(term)}`);
        const data = await res.json();
        // Ignore a response that a newer keystroke has already superseded.
        if (seq !== requestSeq.current) return;

        const next: Suggestion[] = data?.data?.suggestions ?? [];
        setSuggestions(next);
        setShowSuggestions(next.length > 0);
        setActiveIndex(-1);
      } catch {
        // Suggestions are a convenience; failing quietly keeps typing usable.
        if (seq === requestSeq.current) {
          setSuggestions([]);
          setShowSuggestions(false);
        }
      }
    }, SUGGEST_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query]);

  // Dismiss the dropdown when focus or a click goes elsewhere.
  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const closeSuggestions = () => {
    setShowSuggestions(false);
    setActiveIndex(-1);
  };

  /** Go straight to a suggested recipe — it is an exact pick, not a query. */
  const selectSuggestion = (suggestion: Suggestion) => {
    suppressFetch.current = true;
    setQuery(suggestion.title);
    closeSuggestions();
    router.push(`/recipes/${suggestion.slug}`);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSuggestions || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === 'Enter') {
      // Only intercept Enter when a suggestion is actually highlighted, so a
      // plain Enter still runs the full hybrid search.
      if (activeIndex >= 0) {
        e.preventDefault();
        selectSuggestion(suggestions[activeIndex]);
      } else {
        closeSuggestions();
      }
    } else if (e.key === 'Escape') {
      closeSuggestions();
    }
  };

  const handleClear = () => {
    setQuery('');
    setSuggestions([]);
    closeSuggestions();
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
          onSearchResults([], [], query.trim(), null);
        }
        alert(`Search error: ${errorMessage}`);
        return;
      }

      const strong: any[] = data.data?.results ?? [];
      const weak: any[] = data.data?.weakResults ?? [];
      const searchId: string | null = data.data?.searchId ?? null;

      if (data.success && (strong.length > 0 || weak.length > 0)) {
        // Only jump straight to a result the reranker was confident about.
        // Auto-navigating to a weak match is worse than showing the list.
        if (autoSelectTopResult && strong.length > 0 && strong[0].slug) {
          // Auto-navigation is still a choice of result 1: log it like a click.
          if (searchId && strong[0]._id) {
            fetch('/api/search/click', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ searchId, recipeId: strong[0]._id, position: 1 }),
              keepalive: true,
            }).catch(() => {});
          }
          router.push(`/recipes/${strong[0].slug}`);
        } else if (onSearchResults) {
          onSearchResults(strong, weak, query.trim(), searchId);
        } else {
          console.log('Search results:', strong, 'weak:', weak);
        }
      } else if (onSearchResults) {
        onSearchResults([], [], query.trim(), null);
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
      <div className={styles.searchContainer} ref={containerRef}>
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
            onKeyDown={handleKeyDown}
            onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
            disabled={isSearching}
            role="combobox"
            aria-expanded={showSuggestions}
            aria-controls="recipe-suggestions"
            aria-autocomplete="list"
            aria-activedescendant={
              activeIndex >= 0 ? `recipe-suggestion-${activeIndex}` : undefined
            }
            autoComplete="off"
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

        {showSuggestions && suggestions.length > 0 && (
          <ul className={styles.suggestions} id="recipe-suggestions" role="listbox">
            {suggestions.map((suggestion, index) => (
              <li
                key={suggestion._id}
                id={`recipe-suggestion-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                className={`${styles.suggestion} ${index === activeIndex ? styles.suggestionActive : ''}`}
                // onMouseDown, not onClick: the container's mousedown handler
                // closes the dropdown before a click would ever fire.
                onMouseDown={() => selectSuggestion(suggestion)}
                onMouseEnter={() => setActiveIndex(index)}
              >
                <span className={styles.suggestionTitle}>{suggestion.title}</span>
                {suggestion.cuisine && (
                  <span className={styles.suggestionCuisine}>{suggestion.cuisine}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <SearchSettings isOpen={showSettings} onClose={() => setShowSettings(false)} />
    </>
  );
}
