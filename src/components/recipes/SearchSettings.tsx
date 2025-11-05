'use client';

import { useState, useEffect } from 'react';
import styles from './SearchSettings.module.css';

interface SearchSettingsProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SearchSettings({ isOpen, onClose }: SearchSettingsProps) {
  const [searchType, setSearchType] = useState<'fulltext' | 'semantic'>('fulltext');
  const [autoSelectTopResult, setAutoSelectTopResult] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Load preferences
  useEffect(() => {
    async function loadPreferences() {
      try {
        const response = await fetch('/api/user/search-preferences');
        const data = await response.json();

        if (data.success && data.data) {
          setSearchType(data.data.searchType);
          setAutoSelectTopResult(data.data.autoSelectTopResult);
        }
      } catch (error) {
        console.error('Failed to load search preferences:', error);
      } finally {
        setIsLoading(false);
      }
    }

    if (isOpen) {
      loadPreferences();
    }
  }, [isOpen]);

  // Save preferences
  const savePreferences = async () => {
    setIsSaving(true);
    try {
      const response = await fetch('/api/user/search-preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          searchType,
          autoSelectTopResult,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to save preferences');
      }

      onClose();
    } catch (error) {
      console.error('Failed to save preferences:', error);
      alert('Failed to save preferences. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div className={styles.overlay} onClick={onClose} />
      <div className={styles.modal}>
        <div className={styles.header}>
          <h2 className={styles.title}>Search Settings</h2>
          <button onClick={onClose} className={styles.closeButton}>
            ×
          </button>
        </div>

        {isLoading ? (
          <div className={styles.loading}>Loading...</div>
        ) : (
          <div className={styles.content}>
            <div className={styles.section}>
              <h3 className={styles.sectionTitle}>Search Type</h3>
              <div className={styles.radioGroup}>
                <label className={styles.radioLabel}>
                  <input
                    type="radio"
                    name="searchType"
                    value="fulltext"
                    checked={searchType === 'fulltext'}
                    onChange={(e) => setSearchType(e.target.value as 'fulltext')}
                    className={styles.radio}
                  />
                  <div className={styles.radioContent}>
                    <span className={styles.radioTitle}>Full-Text Search</span>
                    <span className={styles.radioDescription}>
                      Fast keyword-based search with fuzzy matching
                    </span>
                  </div>
                </label>

                <label className={styles.radioLabel}>
                  <input
                    type="radio"
                    name="searchType"
                    value="semantic"
                    checked={searchType === 'semantic'}
                    onChange={(e) => setSearchType(e.target.value as 'semantic')}
                    className={styles.radio}
                  />
                  <div className={styles.radioContent}>
                    <span className={styles.radioTitle}>Semantic Search</span>
                    <span className={styles.radioDescription}>
                      AI-powered search that understands meaning and context
                    </span>
                  </div>
                </label>
              </div>
            </div>

            <div className={styles.section}>
              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  checked={autoSelectTopResult}
                  onChange={(e) => setAutoSelectTopResult(e.target.checked)}
                  className={styles.checkbox}
                />
                <div className={styles.checkboxContent}>
                  <span className={styles.checkboxTitle}>Auto-open Top Result</span>
                  <span className={styles.checkboxDescription}>
                    Automatically open the highest-ranked recipe when searching
                  </span>
                </div>
              </label>
            </div>
          </div>
        )}

        <div className={styles.footer}>
          <button onClick={onClose} className={styles.cancelButton}>
            Cancel
          </button>
          <button
            onClick={savePreferences}
            className={styles.saveButton}
            disabled={isSaving || isLoading}
          >
            {isSaving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>
    </>
  );
}
