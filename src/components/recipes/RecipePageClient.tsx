'use client';

import { useState, useCallback } from 'react';
import { RecipeContent } from './RecipeContent';
import { ResetProgressButton } from './ResetProgressButton';
import { RecipeMenu } from './RecipeMenu';
import { CookingHistory } from './CookingHistory';
import type { IRecipe } from '@/server/models/recipe.model';
import styles from './RecipePageClient.module.css';

interface RecipePageClientProps {
  recipe: IRecipe;
}

export function RecipePageClient({ recipe }: RecipePageClientProps) {
  const [hasProgress, setHasProgress] = useState(false);
  const [resetTrigger, setResetTrigger] = useState(0);

  const handleProgressChange = useCallback((ingredients: Set<number>, steps: Set<number>) => {
    setHasProgress(ingredients.size > 0 || steps.size > 0);
  }, []);

  const handleReset = useCallback(() => {
    setResetTrigger((prev) => prev + 1);
    setHasProgress(false);
  }, []);

  return (
    <>
      <header className={styles.header}>
        <div className={styles.meta}>
          <div className={styles.metaLeft}>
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
          </div>
          <div className={styles.metaRight}>
            <ResetProgressButton
              slug={recipe.slug}
              hasProgress={hasProgress}
              onReset={handleReset}
            />
            <RecipeMenu
              recipeSlug={recipe.slug}
              recipeTitle={recipe.title}
              recipeDescription={recipe.description}
            />
          </div>
        </div>
      </header>

      <div className={styles.content}>
        <RecipeContent
          slug={recipe.slug}
          content={recipe.content}
          onProgressChange={handleProgressChange}
          resetTrigger={resetTrigger}
        />
      </div>

      <CookingHistory recipeSlug={recipe.slug} />
    </>
  );
}
