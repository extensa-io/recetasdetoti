'use client';

import { useState } from 'react';
import styles from './ResetProgressButton.module.css';

interface ResetProgressButtonProps {
  slug: string;
  hasProgress: boolean;
  onReset: () => void;
}

export function ResetProgressButton({ slug, hasProgress, onReset }: ResetProgressButtonProps) {
  const [isResetting, setIsResetting] = useState(false);

  const handleResetClick = async () => {
    setIsResetting(true);

    try {
      const response = await fetch(`/api/recipes/${slug}/progress`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();

      if (data.success) {
        onReset();
      } else {
        throw new Error(data.error || 'Failed to reset progress');
      }
    } catch (error) {
      console.error('Failed to reset progress:', error);
      alert('Failed to reset progress. Please try again.');
    } finally {
      setIsResetting(false);
    }
  };

  if (!hasProgress) {
    return null;
  }

  return (
    <button
      onClick={handleResetClick}
      className={styles.resetButton}
      title="Reset Progress"
      disabled={isResetting}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/>
        <path d="M21 3v5h-5"/>
        <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/>
        <path d="M3 21v-5h5"/>
      </svg>
      {isResetting ? 'Resetting...' : 'Reset'}
    </button>
  );
}
