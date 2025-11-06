'use client';

import { useRouter } from 'next/navigation';
import styles from './AddRecipeButton.module.css';

export function AddRecipeButton() {
  const router = useRouter();

  return (
    <button
      onClick={() => router.push('/recipes/new')}
      className={styles.fab}
      title="Add new recipe"
      aria-label="Add new recipe"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <line x1="12" y1="5" x2="12" y2="19"></line>
        <line x1="5" y1="12" x2="19" y2="12"></line>
      </svg>
    </button>
  );
}
