'use client';

import { useState } from 'react';
import { useCookingSession } from './CookingSessionProvider';
import styles from './StartCookingButton.module.css';

interface StartCookingButtonProps {
  slug: string;
}

export function StartCookingButton({ slug }: StartCookingButtonProps) {
  const { isInSession, startCooking, stopCooking } = useCookingSession();
  const [busy, setBusy] = useState(false);
  const active = isInSession(slug);

  const handleClick = async () => {
    setBusy(true);
    try {
      if (active) {
        await stopCooking(slug);
      } else {
        await startCooking(slug);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      className={`${styles.button} ${active ? styles.active : ''}`}
      onClick={handleClick}
      disabled={busy}
      aria-pressed={active}
    >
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
      {active ? 'Finish' : 'Start cooking'}
    </button>
  );
}
