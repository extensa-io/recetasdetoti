'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCookingSession } from './CookingSessionProvider';
import styles from './CookingSessionBar.module.css';

export function CookingSessionBar() {
  const { sessions, stopCooking, clearAll } = useCookingSession();
  const pathname = usePathname();
  const [confirmingClear, setConfirmingClear] = useState(false);

  // Reserve space so the fixed bar never hides page content.
  useEffect(() => {
    if (sessions.length > 0) {
      document.body.classList.add('has-cooking-bar');
    } else {
      document.body.classList.remove('has-cooking-bar');
    }
    return () => document.body.classList.remove('has-cooking-bar');
  }, [sessions.length]);

  if (sessions.length === 0) {
    return null;
  }

  const currentSlug =
    pathname && pathname.startsWith('/recipes/')
      ? decodeURIComponent(pathname.split('/')[2] ?? '')
      : null;

  return (
    <div className={styles.bar} role="region" aria-label="Cooking session">
      <span className={styles.label}>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M8.5 2v4M15.5 2v4M12 2v4" />
          <path d="M4 10h16a0 0 0 0 1 0 0v1a8 8 0 0 1-16 0v-1a0 0 0 0 1 0 0z" />
          <line x1="6" y1="22" x2="18" y2="22" />
        </svg>
        Cooking
      </span>

      <div className={styles.chips}>
        {sessions.map((s) => {
          const active = s.slug === currentSlug;
          return (
            <div
              key={s.recipeId}
              className={`${styles.chip} ${active ? styles.active : ''}`}
            >
              <Link
                href={`/recipes/${s.slug}`}
                className={styles.chipLink}
                title={s.title}
              >
                {s.title}
              </Link>
              <button
                type="button"
                className={styles.remove}
                aria-label={`Remove ${s.title} from cooking session`}
                onClick={() => stopCooking(s.slug)}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>

      <Link
        href="/cooking/ingredients"
        className={styles.ingredients}
        aria-label="View consolidated ingredients"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
          <line x1="3" y1="6" x2="21" y2="6" />
          <path d="M16 10a4 4 0 0 1-8 0" />
        </svg>
        Ingredients
      </Link>

      <button
        type="button"
        className={styles.clear}
        onClick={() => setConfirmingClear(true)}
        aria-label="Clear cooking session"
      >
        Clear
      </button>

      {confirmingClear && (
        <div
          className={styles.modalOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-session-title"
          onClick={() => setConfirmingClear(false)}
        >
          <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
            <h2 id="clear-session-title" className={styles.modalTitle}>
              Clear cooking session?
            </h2>
            <p className={styles.modalText}>
              This removes all {sessions.length}{' '}
              {sessions.length === 1 ? 'recipe' : 'recipes'} from the cooking
              bar. This cannot be undone.
            </p>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.modalCancel}
                onClick={() => setConfirmingClear(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={styles.modalConfirm}
                onClick={() => {
                  setConfirmingClear(false);
                  void clearAll();
                }}
              >
                Clear all
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
