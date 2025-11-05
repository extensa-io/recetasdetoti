'use client';

import styles from './SearchBar.module.css';

export function SearchBar() {
  return (
    <div className={styles.searchContainer}>
      <div className={styles.searchWrapper}>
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
          placeholder="Search recipes... (coming soon)"
          disabled
        />
      </div>
    </div>
  );
}
