'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useCookingSession } from './CookingSessionProvider';
import styles from './RecipeList.module.css';

interface Recipe {
  _id: string;
  slug: string;
  title: string;
  difficulty?: string;
  cuisine?: string;
  score?: number;
}

interface RecipeListProps {
  recipes?: Recipe[] | null;
}

export function RecipeList({ recipes: providedRecipes }: RecipeListProps = {}) {
  const [fetchedRecipes, setFetchedRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { sessions } = useCookingSession();

  // When a search is active we render its results verbatim (relevance-ranked);
  // for the full browse list we pin active cooking-session recipes to the top.
  const isSearchActive = providedRecipes !== null && providedRecipes !== undefined;

  // Use provided recipes if available, otherwise use fetched recipes
  const recipes = isSearchActive ? providedRecipes : fetchedRecipes;

  const sessionOrder = new Map(sessions.map((s, i) => [s.slug, i]));
  const displayRecipes = isSearchActive
    ? recipes
    : [...recipes].sort((a, b) => {
        const ai = sessionOrder.has(a.slug) ? sessionOrder.get(a.slug)! : Infinity;
        const bi = sessionOrder.has(b.slug) ? sessionOrder.get(b.slug)! : Infinity;
        return ai - bi;
      });

  useEffect(() => {
    // Only fetch if no recipes are provided
    if (providedRecipes === null || providedRecipes === undefined) {
      async function fetchRecipes() {
        try {
          const response = await fetch('/api/recipes');
          const data = await response.json();

          if (data.success) {
            setFetchedRecipes(data.data);
          } else {
            setError(data.error || 'Failed to load recipes');
          }
        } catch (err) {
          setError('Failed to load recipes');
          console.error('Error fetching recipes:', err);
        } finally {
          setLoading(false);
        }
      }

      fetchRecipes();
    } else {
      setLoading(false);
    }
  }, [providedRecipes]);

  if (loading) {
    return (
      <div className={styles.loading}>
        <div className={styles.spinner}></div>
        <p>Loading recipes...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.error}>
        <p>{error}</p>
      </div>
    );
  }

  if (recipes.length === 0) {
    return (
      <div className={styles.empty}>
        <p>No recipes found. Import some recipes to get started!</p>
      </div>
    );
  }

  return (
    <div className={styles.recipeList}>
      <ul className={styles.list}>
        {displayRecipes.map((recipe) => {
          const inSession = sessionOrder.has(recipe.slug);
          return (
            <li
              key={recipe._id}
              className={`${styles.listItem} ${inSession ? styles.cooking : ''}`}
            >
              <Link href={`/recipes/${recipe.slug}`} className={styles.link}>
                <span className={styles.title}>{recipe.title}</span>
                {inSession && <span className={styles.cookingBadge}>cooking</span>}
                {recipe.cuisine && (
                  <span className={styles.cuisine}>{recipe.cuisine}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
