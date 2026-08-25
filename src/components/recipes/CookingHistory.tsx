'use client';

import { useState, useEffect } from 'react';
import styles from './CookingHistory.module.css';

interface CookingHistoryProps {
  recipeSlug: string;
}

interface HistoryEntry {
  id: string;
  cookedAt: string;
}

interface HistoryData {
  lastCooked: string | null;
  totalCount: number;
  history: HistoryEntry[];
}

export function CookingHistory({ recipeSlug }: CookingHistoryProps) {
  const [historyData, setHistoryData] = useState<HistoryData | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchHistory = async () => {
    try {
      const response = await fetch(`/api/recipes/${recipeSlug}/cooking-history`);
      const data = await response.json();

      if (data.success) {
        setHistoryData(data.data);
      }
    } catch (err) {
      console.error('Error fetching cooking history:', err);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [recipeSlug]);

  const handleCookedToday = async () => {
    setIsRecording(true);
    setError(null);

    try {
      // Send the browser's own calendar date so "today" means the cook's
      // today, not the serverless region's.
      const now = new Date();
      const localDate = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, '0'),
        String(now.getDate()).padStart(2, '0'),
      ].join('-');

      const response = await fetch(`/api/recipes/${recipeSlug}/cooking-history`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ localDate, tzOffsetMinutes: now.getTimezoneOffset() }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to record cooking event');
      }

      // Refresh history
      await fetchHistory();
    } catch (err) {
      console.error('Error recording cooking event:', err);
      setError(err instanceof Error ? err.message : 'Failed to record cooking event');
    } finally {
      setIsRecording(false);
    }
  };

  const handleResetHistory = async () => {
    setIsDeleting(true);
    setError(null);

    try {
      const response = await fetch(`/api/recipes/${recipeSlug}/cooking-history`, {
        method: 'DELETE',
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to reset cooking history');
      }

      // Close modal and refresh history
      setShowResetConfirm(false);
      await fetchHistory();
    } catch (err) {
      console.error('Error resetting cooking history:', err);
      setError(err instanceof Error ? err.message : 'Failed to reset cooking history');
      setShowResetConfirm(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - date.getTime());
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      return 'Today';
    } else if (diffDays === 1) {
      return 'Yesterday';
    } else if (diffDays < 7) {
      return `${diffDays} days ago`;
    } else {
      return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.actionSection}>
        <button
          className={styles.cookedButton}
          onClick={handleCookedToday}
          disabled={isRecording}
        >
          {isRecording ? (
            <>
              <svg className={styles.spinner} viewBox="0 0 24 24">
                <circle
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                  fill="none"
                  strokeDasharray="32"
                  strokeDashoffset="32"
                />
              </svg>
              Recording...
            </>
          ) : (
            <>
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                <circle cx="12" cy="7" r="4"></circle>
              </svg>
              I cooked it today
            </>
          )}
        </button>

        {historyData && historyData.lastCooked && (
          <p className={styles.lastCooked}>
            Last prepared: {formatDate(historyData.lastCooked)}
          </p>
        )}
      </div>

      {error && (
        <div className={styles.error}>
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
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
          <span>{error}</span>
        </div>
      )}

      {historyData && historyData.totalCount > 0 && (
        <div className={styles.historySection}>
          <button
            className={styles.historyToggle}
            onClick={() => setIsExpanded(!isExpanded)}
          >
            <span>
              Cooking History ({historyData.totalCount} time
              {historyData.totalCount !== 1 ? 's' : ''})
            </span>
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={isExpanded ? styles.iconExpanded : ''}
            >
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </button>

          {isExpanded && (
            <div className={styles.historyList}>
              <div className={styles.historyHeader}>
                <button
                  className={styles.resetButton}
                  onClick={() => setShowResetConfirm(true)}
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
                  >
                    <polyline points="3 6 5 6 21 6"></polyline>
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                  </svg>
                  Reset History
                </button>
              </div>
              <ul>
                {historyData.history.map((entry) => (
                  <li key={entry.id} className={styles.historyItem}>
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <circle cx="12" cy="12" r="10"></circle>
                      <polyline points="12 6 12 12 16 14"></polyline>
                    </svg>
                    <span>{formatDate(entry.cookedAt)}</span>
                    <span className={styles.fullDate}>
                      {new Date(entry.cookedAt).toLocaleDateString('en-US', {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {showResetConfirm && (
        <div className={styles.confirmOverlay}>
          <div className={styles.confirmDialog}>
            <h3>Reset Cooking History?</h3>
            <p>
              Are you sure you want to delete all cooking history for this recipe?
              This action cannot be undone.
            </p>

            <div className={styles.confirmActions}>
              <button
                className={styles.cancelButton}
                onClick={() => setShowResetConfirm(false)}
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button
                className={styles.deleteButton}
                onClick={handleResetHistory}
                disabled={isDeleting}
              >
                {isDeleting ? (
                  <>
                    <svg className={styles.spinner} viewBox="0 0 24 24">
                      <circle
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                        fill="none"
                        strokeDasharray="32"
                        strokeDashoffset="32"
                      />
                    </svg>
                    Deleting...
                  </>
                ) : (
                  'Reset History'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
