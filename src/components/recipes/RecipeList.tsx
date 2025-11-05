'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import styles from './RecipeList.module.css';

interface Recipe {
  _id: string;
  slug: string;
  title: string;
  difficulty?: string;
  cuisine?: string;
}

export function RecipeList() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchRecipes() {
      try {
        const response = await fetch('/api/recipes/list');
        const data = await response.json();

        if (data.success) {
          setRecipes(data.data);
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
  }, []);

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
        {recipes.map((recipe) => (
          <li key={recipe._id} className={styles.listItem}>
            <Link href={`/recipes/${recipe.slug}`} className={styles.link}>
              <span className={styles.title}>{recipe.title}</span>
              {recipe.difficulty && (
                <span className={`${styles.badge} ${styles[recipe.difficulty]}`}>
                  {recipe.difficulty}
                </span>
              )}
              {recipe.cuisine && (
                <span className={styles.cuisine}>{recipe.cuisine}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
