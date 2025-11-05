'use client';

import { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import styles from './ResetProgressButton.module.css';

interface ResetProgressButtonProps {
  slug: string;
  hasProgress: boolean;
  onReset: () => void;
}

export function ResetProgressButton({ slug, hasProgress, onReset }: ResetProgressButtonProps) {
  const [showResetModal, setShowResetModal] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const handleResetClick = () => {
    setShowResetModal(true);
  };

  const handleResetConfirm = async () => {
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
        setShowResetModal(false);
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

  const handleResetCancel = () => {
    setShowResetModal(false);
  };

  if (!hasProgress) {
    return null;
  }

  return (
    <>
      <button onClick={handleResetClick} className={styles.resetButton} title="Reset Progress">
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
        Reset
      </button>

      <Modal
        isOpen={showResetModal}
        onClose={handleResetCancel}
        title="Reset Progress"
        actions={
          <>
            <button
              onClick={handleResetCancel}
              className={styles.cancelButton}
              disabled={isResetting}
            >
              Cancel
            </button>
            <button
              onClick={handleResetConfirm}
              className={styles.confirmButton}
              disabled={isResetting}
            >
              {isResetting ? 'Resetting...' : 'Reset Progress'}
            </button>
          </>
        }
      >
        <p>
          Are you sure you want to reset your progress for this recipe? This will
          uncheck all ingredients and steps.
        </p>
        <p style={{ marginTop: '1rem', color: '#6b7280' }}>
          This action cannot be undone.
        </p>
      </Modal>
    </>
  );
}
