'use client';

import { useState, useCallback } from 'react';
import type { BilingualData, RecipeLanguage } from '@/server/models/recipe.model';
import { getLanguageUi } from '@/lib/languages';
import styles from './BilingualRecipeContent.module.css';

interface BilingualRecipeContentProps {
  title: string;
  language: RecipeLanguage;
  bilingualData: BilingualData;
  cuisine?: string;
  servings?: string | null;
  prepTime?: string | null;
  cookTime?: string | null;
}

/** "Ingredientes · Ingredients", but just "Ingredients" when the two collide. */
function bilingualLabel(original: string, english: string) {
  const sep = '\u00a0\u00b7\u00a0';
  return original === english ? english : `${original}${sep}${english}`;
}

/** Renders a step's original text with vocab words highlighted as tooltips */
function StepWithVocab({
  text,
  vocab,
}: {
  text: string;
  vocab: Array<{ word: string; translation: string }>;
}) {
  if (!vocab || vocab.length === 0) return <>{text}</>;

  // Sort by length descending so longer phrases match before sub-words
  const sorted = [...vocab].sort((a, b) => b.word.length - a.word.length);

  // Build a regex that matches any of the vocab words (case-insensitive, whole-word where possible)
  const pattern = sorted
    .map((v) => v.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const regex = new RegExp(`(${pattern})`, 'gi');

  const parts = text.split(regex);
  const vocabMap = new Map(vocab.map((v) => [v.word.toLowerCase(), v.translation]));

  return (
    <>
      {parts.map((part, i) => {
        const translation = vocabMap.get(part.toLowerCase());
        if (translation) {
          return (
            <span key={i} className={styles.vocab} title={translation} tabIndex={0}>
              {part}
            </span>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

export function BilingualRecipeContent({
  title,
  language,
  bilingualData,
  cuisine,
  servings,
  prepTime,
  cookTime,
}: BilingualRecipeContentProps) {
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(new Set());
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(new Set());

  const toggleIngredient = useCallback((i: number) => {
    setCheckedIngredients((prev) => {
      const next = new Set(prev);
      next.has(i) ? next.delete(i) : next.add(i);
      return next;
    });
  }, []);

  const toggleStep = useCallback((i: number) => {
    setCheckedSteps((prev) => {
      const next = new Set(prev);
      next.has(i) ? next.delete(i) : next.add(i);
      return next;
    });
  }, []);

  const ui = getLanguageUi(language);

  const meta = [
    cuisine && cuisine,
    servings && `Serves ${servings}`,
    prepTime && `Prep ${prepTime}`,
    cookTime && `Cook ${cookTime}`,
  ].filter(Boolean);

  return (
    <div className={styles.page}>

      {/* Title */}
      <h1 className={styles.title}>{title}</h1>

      <div className={styles.divider}>
        <span className={styles.dividerIcon}>{ui.dividerIcon}</span>
      </div>

      {meta.length > 0 && (
        <p className={styles.meta}>{meta.join(' · ')}</p>
      )}

      {/* Ingredients */}
      <p className={styles.sectionLabel}>
        {bilingualLabel(ui.ingredients, 'Ingredients')}
        {servings && <> &nbsp;·&nbsp; {servings} servings</>}
      </p>

      <div className={styles.ingredientsGrid}>
        <div className={`${styles.ingCol} ${styles.ingColOrig}`}>
          <p className={styles.colHeader}>{ui.flag} {ui.nativeName}</p>
          <ul className={styles.ingList}>
            {bilingualData.ingredients.map((ing, i) => (
              <li
                key={i}
                className={`${styles.ingItem} ${checkedIngredients.has(i) ? styles.checked : ''}`}
              >
                <input
                  type="checkbox"
                  id={`bil-ing-${i}`}
                  checked={checkedIngredients.has(i)}
                  onChange={() => toggleIngredient(i)}
                  className={styles.checkbox}
                />
                <label htmlFor={`bil-ing-${i}`}>{ing.original}</label>
              </li>
            ))}
          </ul>
        </div>
        <div className={`${styles.ingCol} ${styles.ingColEn}`}>
          <p className={styles.colHeader}>🇬🇧 English</p>
          <ul className={styles.ingList}>
            {bilingualData.ingredients.map((ing, i) => (
              <li
                key={i}
                className={`${styles.ingItem} ${checkedIngredients.has(i) ? styles.checked : ''}`}
                onClick={() => toggleIngredient(i)}
              >
                {ing.english}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Steps */}
      <div className={styles.stepsContainer}>
        <p className={styles.sectionLabel}>{bilingualLabel(ui.method, 'Method')}</p>

        {bilingualData.steps.map((step, i) => (
          <div
            key={i}
            className={`${styles.stepPair} ${checkedSteps.has(i) ? styles.stepDone : ''}`}
            style={{ animationDelay: `${i * 0.05}s` }}
          >
            <div className={`${styles.stepCell} ${styles.stepCellOrig}`}>
              <input
                type="checkbox"
                id={`bil-step-${i}`}
                checked={checkedSteps.has(i)}
                onChange={() => toggleStep(i)}
                className={styles.checkbox}
              />
              <span className={styles.stepNum}>{i + 1}</span>
              <span><StepWithVocab text={step.original} vocab={step.vocab} /></span>
            </div>
            <div
              className={`${styles.stepCell} ${styles.stepCellEn}`}
              onClick={() => toggleStep(i)}
            >
              <span className={styles.stepNum}>{i + 1}</span>
              {step.english}
            </div>
          </div>
        ))}
      </div>

      {/* Vocabulary legend */}
      {bilingualData.vocabLegend.length > 0 && (
        <div className={styles.legend}>
          <h3 className={styles.legendTitle}>
            📖 {bilingualLabel(ui.vocabulary, 'Key vocabulary')}
          </h3>
          <div className={styles.vocabGrid}>
            {bilingualData.vocabLegend.map((entry, i) => (
              <div key={i} className={styles.vocabEntry}>
                <span className={styles.vocabOrig}>{entry.word}</span>
                <span className={styles.vocabArrow}> → </span>
                <span className={styles.vocabEn}>{entry.translation}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
