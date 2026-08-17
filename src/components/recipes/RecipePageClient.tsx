'use client';

import { useState, useCallback } from 'react';
import { RecipeContent } from './RecipeContent';
import { BilingualRecipeContent } from './BilingualRecipeContent';
import { ResetProgressButton } from './ResetProgressButton';
import { StartCookingButton } from './StartCookingButton';
import { RecipeMenu } from './RecipeMenu';
import { CookingHistory } from './CookingHistory';
import type { IRecipe } from '@/server/models/recipe.model';
import { BILINGUAL_LANGUAGES } from '@/lib/languages';
import styles from './RecipePageClient.module.css';

interface RecipePageClientProps {
  recipe: IRecipe;
}

const DIVIDER_ICONS: Record<string, string> = {
  italian: '🍝', french: '🥐', portuguese: '🫘', spanish: '🥘',
  mexican: '🌮', indian: '🍛', asian: '🥢', american: '🍔',
  greek: '🫒', irish: '🥔', german: '🥨', latin: '🫕',
  'middle eastern': '🧆',
};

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

  const isBilingual =
    recipe.language && BILINGUAL_LANGUAGES.has(recipe.language) && recipe.bilingualData;

  if (isBilingual) {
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
            </div>
            <div className={styles.metaRight}>
              <StartCookingButton slug={recipe.slug} />
              <RecipeMenu
                recipeSlug={recipe.slug}
                recipeTitle={recipe.title}
                recipeDescription={undefined}
                recipeLanguage={recipe.language}
                hasBilingualData={!!recipe.bilingualData}
              />
            </div>
          </div>
        </header>

        <div className={styles.bilingualContent}>
          <BilingualRecipeContent
            title={recipe.title}
            language={recipe.language!}
            bilingualData={recipe.bilingualData!}
            cuisine={recipe.cuisine ?? undefined}
            servings={recipe.servings}
            prepTime={recipe.prepTime}
            cookTime={recipe.cookTime}
          />
        </div>

        <CookingHistory recipeSlug={recipe.slug} />
      </>
    );
  }

  const dividerIcon =
    (recipe.cuisine && DIVIDER_ICONS[recipe.cuisine.toLowerCase()]) || '🍴';

  const metaParts = [
    recipe.cuisine,
    recipe.servings && `Serves ${recipe.servings}`,
    recipe.prepTime && `Prep ${recipe.prepTime}`,
    recipe.cookTime && `Cook ${recipe.cookTime}`,
  ].filter(Boolean) as string[];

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
          </div>
          <div className={styles.metaRight}>
            <StartCookingButton slug={recipe.slug} />
            <ResetProgressButton
              slug={recipe.slug}
              hasProgress={hasProgress}
              onReset={handleReset}
            />
            <RecipeMenu
              recipeSlug={recipe.slug}
              recipeTitle={recipe.title}
              recipeDescription={undefined}
              recipeLanguage={recipe.language}
              hasBilingualData={!!recipe.bilingualData}
            />
          </div>
        </div>
      </header>

      <h1 className={styles.title}>{recipe.title}</h1>

      <div className={styles.divider}>
        <span className={styles.dividerIcon}>{dividerIcon}</span>
      </div>

      {metaParts.length > 0 && (
        <p className={styles.recipeMeta}>{metaParts.join(' · ')}</p>
      )}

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
