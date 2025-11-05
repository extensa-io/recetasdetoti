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

  // Handle reset trigger from parent
  useEffect(() => {
    if (resetTrigger && resetTrigger > 0) {
      setCheckedIngredients(new Set());
      setCheckedSteps(new Set());
      onProgressChange?.(new Set(), new Set());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetTrigger]);

  // Parse content into sections
  const sections = parseContent(content);

  // Load progress on mount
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

  // Save progress when checkboxes change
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
      const newChecked = new Set(prev);
      if (newChecked.has(index)) {
        newChecked.delete(index);
      } else {
        newChecked.add(index);
      }
      void saveProgress(newChecked, checkedSteps);
      onProgressChange?.(newChecked, checkedSteps);
      return newChecked;
    });
  };

  const toggleStep = (index: number) => {
    setCheckedSteps((prev) => {
      const newChecked = new Set(prev);
      if (newChecked.has(index)) {
        newChecked.delete(index);
      } else {
        newChecked.add(index);
      }
      void saveProgress(checkedIngredients, newChecked);
      onProgressChange?.(checkedIngredients, newChecked);
      return newChecked;
    });
  };

  if (isLoading) {
    return <div className={styles.loading}>Loading recipe...</div>;
  }

  return (
    <div className={styles.content}>
      {sections.map((section, idx) => {
        switch (section.type) {
          case 'heading':
            const Tag = `h${section.level}` as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
            return (
              <Tag key={idx} className={styles[`h${section.level}`]}>
                {section.content}
              </Tag>
            );

          case 'ingredient':
            return (
              <div key={idx} className={styles.ingredientItem}>
                <input
                  type="checkbox"
                  id={`ingredient-${section.index}`}
                  checked={checkedIngredients.has(section.index!)}
                  onChange={() => toggleIngredient(section.index!)}
                  className={styles.checkbox}
                />
                <label
                  htmlFor={`ingredient-${section.index}`}
                  className={checkedIngredients.has(section.index!) ? styles.checked : ''}
                >
                  {section.content}
                </label>
              </div>
            );

          case 'step':
            return (
              <div key={idx} className={styles.stepItem}>
                <input
                  type="checkbox"
                  id={`step-${section.index}`}
                  checked={checkedSteps.has(section.index!)}
                  onChange={() => toggleStep(section.index!)}
                  className={styles.checkbox}
                />
                <label
                  htmlFor={`step-${section.index}`}
                  className={checkedSteps.has(section.index!) ? styles.checked : ''}
                >
                  <span className={styles.stepNumber}>{section.index! + 1}.</span>
                  {section.content}
                </label>
              </div>
            );

          case 'empty':
            return <br key={idx} />;

          case 'text':
          default:
            return <p key={idx} className={styles.text}>{section.content}</p>;
        }
      })}
    </div>
  );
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

    // Empty line
    if (trimmed === '') {
      sections.push({ type: 'empty', content: '' });
      continue;
    }

    // Headings
    if (trimmed.startsWith('# ')) {
      const content = trimmed.slice(2);
      sections.push({ type: 'heading', content, level: 2 });
      // Check if this is ingredients or steps section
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

    // List items (could be ingredients or steps)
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

    // Numbered list (steps)
    const numberedMatch = trimmed.match(/^\d+\.\s+(.+)/);
    if (numberedMatch) {
      const content = numberedMatch[1];
      sections.push({ type: 'step', content, index: stepIndex++ });
      inStepsSection = true;
      continue;
    }

    // Regular text
    sections.push({ type: 'text', content: trimmed });
  }

  return sections;
}
