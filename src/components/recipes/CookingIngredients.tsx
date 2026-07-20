'use client';

import { useEffect, useState } from 'react';
import type { ConsolidatedIngredient } from '@/lib/ingredients';
import styles from './CookingIngredients.module.css';

export function CookingIngredients() {
  const [ingredients, setIngredients] = useState<ConsolidatedIngredient[]>([]);
  const [recipeCount, setRecipeCount] = useState(0);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  );

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const response = await fetch('/api/cooking-session/ingredients');
        const data = await response.json();
        if (cancelled) return;
        if (data.success) {
          setIngredients(data.data.ingredients ?? []);
          setRecipeCount(data.data.recipeCount ?? 0);
          setStatus('ready');
        } else {
          setStatus('error');
        }
      } catch (err) {
        if (cancelled) return;
        console.error('Failed to load consolidated ingredients:', err);
        setStatus('error');
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  // Checked state is local-only: this is a scratch shopping list, not progress.
  const toggle = (index: number) => {
    setChecked((prev) => {
      const next = new Set(prev);
      next.has(index) ? next.delete(index) : next.add(index);
      return next;
    });
  };

  return (
    <div className={styles.wrapper}>
      <header className={styles.header}>
        <h1 className={styles.title}>Shopping List</h1>
        {status === 'ready' && recipeCount > 0 && (
          <p className={styles.subtitle}>
            Combined ingredients from {recipeCount}{' '}
            {recipeCount === 1 ? 'recipe' : 'recipes'} in your session.
          </p>
        )}
      </header>

      {status === 'loading' && (
        <div className={styles.state}>Consolidating your ingredients…</div>
      )}

      {status === 'error' && (
        <div className={styles.state}>
          Something went wrong building the list. Please try again.
        </div>
      )}

      {status === 'ready' && ingredients.length === 0 && (
        <div className={styles.state}>
          No ingredients to show. Start cooking a recipe to build your list.
        </div>
      )}

      {status === 'ready' && ingredients.length > 0 && (
        <div className={styles.ingredientsBox}>
          {ingredients.map((ing, index) => {
            const isChecked = checked.has(index);
            return (
              <div
                key={index}
                className={`${styles.ingredientItem} ${
                  isChecked ? styles.checked : ''
                }`}
              >
                <input
                  type="checkbox"
                  id={`shop-${index}`}
                  checked={isChecked}
                  onChange={() => toggle(index)}
                  className={styles.checkbox}
                />
                <label
                  htmlFor={`shop-${index}`}
                  className={isChecked ? styles.checked : ''}
                >
                  {ing.amount && (
                    <span className={styles.amount}>{ing.amount} </span>
                  )}
                  {ing.item}
                </label>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
