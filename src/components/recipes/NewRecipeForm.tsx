'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import styles from './NewRecipeForm.module.css';

export function NewRecipeForm() {
  const router = useRouter();
  const [recipeText, setRecipeText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!recipeText.trim()) {
      setError('Please paste a recipe');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipeText: recipeText.trim() }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to create recipe');
      }

      if (data.success && data.data.slug) {
        // Redirect to the new recipe page
        router.push(`/recipes/${data.data.slug}`);
      } else {
        throw new Error('Recipe created but no slug returned');
      }
    } catch (err) {
      console.error('Error creating recipe:', err);
      setError(err instanceof Error ? err.message : 'Failed to create recipe. Please try again.');
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    router.push('/');
  };

  return (
    <form onSubmit={handleSubmit} className={styles.form}>
      <div className={styles.formGroup}>
        <textarea
          id="recipeText"
          className={styles.textarea}
          placeholder="Paste your recipe here... Include title, ingredients, instructions, and any other details."
          value={recipeText}
          onChange={(e) => setRecipeText(e.target.value)}
          disabled={isSubmitting}
          rows={20}
        />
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

      <div className={styles.actions}>
        <button
          type="button"
          onClick={handleCancel}
          className={styles.cancelButton}
          disabled={isSubmitting}
        >
          Cancel
        </button>
        <button
          type="submit"
          className={styles.submitButton}
          disabled={isSubmitting || !recipeText.trim()}
        >
          {isSubmitting ? (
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
              Processing...
            </>
          ) : (
            'Create Recipe'
          )}
        </button>
      </div>
    </form>
  );
}
