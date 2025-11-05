'use client';

import { useState, useEffect } from 'react';
import { RecipeContent } from './RecipeContent';
import { ResetProgressButton } from './ResetProgressButton';
import type { IRecipe } from '@/server/models/recipe.model';
import styles from './RecipePageClient.module.css';

interface RecipePageClientProps {
  recipe: IRecipe;
}

export function RecipePageClient({ recipe }: RecipePageClientProps) {
  const [hasProgress, setHasProgress] = useState(false);
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(new Set());
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(new Set());

  // Check if there's any progress
  useEffect(() => {
    setHasProgress(checkedIngredients.size > 0 || checkedSteps.size > 0);
  }, [checkedIngredients, checkedSteps]);

  const handleProgressChange = (ingredients: Set<number>, steps: Set<number>) => {
    setCheckedIngredients(ingredients);
    setCheckedSteps(steps);
  };

  const handleReset = () => {
    setCheckedIngredients(new Set());
    setCheckedSteps(new Set());
  };

  return (
    <>
      <header className={styles.header}>
        <div className={styles.meta}>
          {recipe.difficulty && (
            <span className={`${styles.badge} ${styles[recipe.difficulty]}`}>
              {recipe.difficulty}
            </span>
          )}
          {recipe.cuisine && (
            <span className={styles.cuisine}>{recipe.cuisine}</span>
          )}
          {recipe.tags && recipe.tags.length > 0 && (
            <div className={styles.tags}>
              {recipe.tags.map((tag) => (
                <span key={tag} className={styles.tag}>
                  {tag}
                </span>
              ))}
            </div>
          )}
          <ResetProgressButton
            slug={recipe.slug}
            hasProgress={hasProgress}
            onReset={handleReset}
          />
        </div>
      </header>

      <div className={styles.content}>
        <RecipeContent
          slug={recipe.slug}
          content={recipe.content}
          onProgressChange={handleProgressChange}
        />
      </div>
    </>
  );
}
