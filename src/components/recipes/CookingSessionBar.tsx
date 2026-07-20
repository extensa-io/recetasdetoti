'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCookingSession } from './CookingSessionProvider';
import styles from './CookingSessionBar.module.css';

export function CookingSessionBar() {
  const { sessions, stopCooking, clearAll } = useCookingSession();
  const pathname = usePathname();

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

      <button
        type="button"
        className={styles.clear}
        onClick={clearAll}
        aria-label="Clear cooking session"
      >
        Clear
      </button>
    </div>
  );
}
