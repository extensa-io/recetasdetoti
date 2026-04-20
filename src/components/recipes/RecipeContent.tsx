'use client';

import { useEffect, useState } from 'react';
import styles from './RecipeContent.module.css';

interface RecipeContentProps {
  slug: string;
  content: string;
  onProgressChange?: (ingredients: Set<number>, steps: Set<number>) => void;
  resetTrigger?: number;
}

interface Section {
  type: 'heading' | 'text' | 'ingredient' | 'step' | 'empty';
  content: string;
  level?: number;
  index?: number;
}

export function RecipeContent({ slug, content, onProgressChange, resetTrigger }: RecipeContentProps) {
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(new Set());
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(new Set());
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (resetTrigger && resetTrigger > 0) {
      setCheckedIngredients(new Set());
      setCheckedSteps(new Set());
      onProgressChange?.(new Set(), new Set());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetTrigger]);

  useEffect(() => {
    async function loadProgress() {
      try {
        const response = await fetch(`/api/recipes/${slug}/progress`);
        const data = await response.json();
        if (data.success && data.data) {
          const ingredients = new Set<number>(data.data.checkedIngredients || []);
          const steps = new Set<number>(data.data.checkedSteps || []);
          setCheckedIngredients(ingredients);
          setCheckedSteps(steps);
          onProgressChange?.(ingredients, steps);
        }
      } catch (error) {
        console.error('Failed to load progress:', error);
      } finally {
        setIsLoading(false);
      }
    }
    loadProgress();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const saveProgress = async (ingredients: Set<number>, steps: Set<number>) => {
    try {
      await fetch(`/api/recipes/${slug}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkedIngredients: Array.from(ingredients),
          checkedSteps: Array.from(steps),
        }),
      });
    } catch (error) {
      console.error('Failed to save progress:', error);
    }
  };

  const toggleIngredient = (index: number) => {
    setCheckedIngredients((prev) => {
      const next = new Set(prev);
      next.has(index) ? next.delete(index) : next.add(index);
      void saveProgress(next, checkedSteps);
      onProgressChange?.(next, checkedSteps);
      return next;
    });
  };

  const toggleStep = (index: number) => {
    setCheckedSteps((prev) => {
      const next = new Set(prev);
      next.has(index) ? next.delete(index) : next.add(index);
      void saveProgress(checkedIngredients, next);
      onProgressChange?.(checkedIngredients, next);
      return next;
    });
  };

  if (isLoading) {
    return <div className={styles.loading}>Loading recipe...</div>;
  }

  const sections = parseContent(content);

  // Render sections, grouping consecutive ingredients into one box
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < sections.length) {
    const s = sections[i];

    if (s.type === 'ingredient') {
      // Collect all consecutive ingredients into one bordered box
      const items: Section[] = [];
      while (i < sections.length && sections[i].type === 'ingredient') {
        items.push(sections[i++]);
      }
      nodes.push(
        <div key={`ing-group-${items[0].index}`} className={styles.ingredientsBox}>
          {items.map((item) => {
            const checked = checkedIngredients.has(item.index!);
            return (
              <div
                key={item.index}
                className={`${styles.ingredientItem} ${checked ? styles.checked : ''}`}
              >
                <input
                  type="checkbox"
                  id={`ingredient-${item.index}`}
                  checked={checked}
                  onChange={() => toggleIngredient(item.index!)}
                  className={styles.checkbox}
                />
                <label
                  htmlFor={`ingredient-${item.index}`}
                  className={checked ? styles.checked : ''}
                >
                  {item.content}
                </label>
              </div>
            );
          })}
        </div>
      );
    } else if (s.type === 'step') {
      const checked = checkedSteps.has(s.index!);
      nodes.push(
        <div
          key={`step-${s.index}`}
          className={`${styles.stepCard} ${checked ? styles.stepDone : ''}`}
        >
          <input
            type="checkbox"
            id={`step-${s.index}`}
            checked={checked}
            onChange={() => toggleStep(s.index!)}
            className={styles.checkbox}
          />
          <label
            htmlFor={`step-${s.index}`}
            className={`${styles.stepLabel} ${checked ? styles.checked : ''}`}
          >
            <span className={styles.stepNumber}>{s.index! + 1}.</span>
            {s.content}
          </label>
        </div>
      );
      i++;
    } else {
      switch (s.type) {
        case 'heading': {
          const Tag = `h${s.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
          nodes.push(
            <Tag key={i} className={styles[`h${s.level}` as keyof typeof styles]}>
              {s.content}
            </Tag>
          );
          break;
        }
        case 'text':
          nodes.push(<p key={i} className={styles.text}>{s.content}</p>);
          break;
        case 'empty':
          nodes.push(<br key={i} />);
          break;
        default:
          nodes.push(<p key={i} className={styles.text}>{s.content}</p>);
      }
      i++;
    }
  }

  return <div className={styles.content}>{nodes}</div>;
}

function parseContent(content: string): Section[] {
  const lines = content.split('\n');
  const sections: Section[] = [];
  let ingredientIndex = 0;
  let stepIndex = 0;
  let inIngredientsSection = false;
  let inStepsSection = false;

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed === '') {
      sections.push({ type: 'empty', content: '' });
      continue;
    }

    if (trimmed.startsWith('# ')) {
      const content = trimmed.slice(2);
      sections.push({ type: 'heading', content, level: 2 });
      inIngredientsSection = /ingredient/i.test(content);
      inStepsSection = /step|instruction|direction|preparation|method/i.test(content);
      if (inIngredientsSection) ingredientIndex = 0;
      if (inStepsSection) stepIndex = 0;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      const content = trimmed.slice(3);
      sections.push({ type: 'heading', content, level: 3 });
      inIngredientsSection = /ingredient/i.test(content);
      inStepsSection = /step|instruction|direction|preparation|method/i.test(content);
      if (inIngredientsSection) ingredientIndex = 0;
      if (inStepsSection) stepIndex = 0;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      const content = trimmed.slice(4);
      sections.push({ type: 'heading', content, level: 4 });
      inIngredientsSection = /ingredient/i.test(content);
      inStepsSection = /step|instruction|direction|preparation|method/i.test(content);
      if (inIngredientsSection) ingredientIndex = 0;
      if (inStepsSection) stepIndex = 0;
      continue;
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const content = trimmed.slice(2);
      if (inIngredientsSection) {
        sections.push({ type: 'ingredient', content, index: ingredientIndex++ });
      } else if (inStepsSection) {
        sections.push({ type: 'step', content, index: stepIndex++ });
      } else {
        sections.push({ type: 'text', content: trimmed });
      }
      continue;
    }

    const numberedMatch = trimmed.match(/^\d+\.\s+(.+)/);
    if (numberedMatch) {
      const content = numberedMatch[1];
      sections.push({ type: 'step', content, index: stepIndex++ });
      inStepsSection = true;
      continue;
    }

    sections.push({ type: 'text', content: trimmed });
  }

  return sections;
}
