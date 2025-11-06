'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import styles from './EditRecipeForm.module.css';

interface RecipeData {
  _id?: string;
  slug: string;
  title: string;
  content: string;
  difficulty: string;
  cuisine: string;
  tags: string[];
  servings: string;
  prepTime: string;
  cookTime: string;
}

interface EditRecipeFormProps {
  recipe: RecipeData;
}

export function EditRecipeForm({ recipe }: EditRecipeFormProps) {
  const router = useRouter();
  const [formData, setFormData] = useState({
    title: recipe.title,
    content: recipe.content,
    difficulty: recipe.difficulty,
    cuisine: recipe.cuisine,
    tags: recipe.tags.join(', '),
    servings: recipe.servings,
    prepTime: recipe.prepTime,
    cookTime: recipe.cookTime,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.title.trim() || !formData.content.trim()) {
      setError('Title and content are required');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      // Parse tags from comma-separated string
      const tagsArray = formData.tags
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0);

      const updateData = {
        title: formData.title.trim(),
        content: formData.content.trim(),
        difficulty: formData.difficulty || null,
        cuisine: formData.cuisine || null,
        tags: tagsArray,
        servings: formData.servings || null,
        prepTime: formData.prepTime || null,
        cookTime: formData.cookTime || null,
      };

      const response = await fetch(`/api/recipes/${recipe.slug}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updateData),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to update recipe');
      }

      if (data.success) {
        // Redirect back to the recipe page
        router.push(`/recipes/${recipe.slug}`);
      } else {
        throw new Error('Recipe update failed');
      }
    } catch (err) {
      console.error('Error updating recipe:', err);
      setError(err instanceof Error ? err.message : 'Failed to update recipe. Please try again.');
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    router.push(`/recipes/${recipe.slug}`);
  };

  return (
    <form onSubmit={handleSubmit} className={styles.form}>
      {/* Title */}
      <div className={styles.formGroup}>
        <label htmlFor="title" className={styles.label}>
          Title <span className={styles.required}>*</span>
        </label>
        <input
          type="text"
          id="title"
          name="title"
          className={styles.input}
          value={formData.title}
          onChange={handleChange}
          disabled={isSubmitting}
          required
        />
      </div>

      {/* Markdown Content */}
      <div className={styles.formGroup}>
        <label htmlFor="content" className={styles.label}>
          Content (Markdown) <span className={styles.required}>*</span>
        </label>
        <textarea
          id="content"
          name="content"
          className={styles.textarea}
          placeholder="Recipe content in markdown format..."
          value={formData.content}
          onChange={handleChange}
          disabled={isSubmitting}
          rows={20}
          required
        />
      </div>

      {/* Metadata Section */}
      <div className={styles.metadataSection}>
        <h3 className={styles.sectionTitle}>Metadata</h3>

        <div className={styles.row}>
          {/* Difficulty */}
          <div className={styles.formGroup}>
            <label htmlFor="difficulty" className={styles.label}>
              Difficulty
            </label>
            <select
              id="difficulty"
              name="difficulty"
              className={styles.select}
              value={formData.difficulty}
              onChange={handleChange}
              disabled={isSubmitting}
            >
              <option value="">Select difficulty</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>

          {/* Cuisine */}
          <div className={styles.formGroup}>
            <label htmlFor="cuisine" className={styles.label}>
              Cuisine
            </label>
            <input
              type="text"
              id="cuisine"
              name="cuisine"
              className={styles.input}
              placeholder="e.g., Italian, Mexican, Spanish"
              value={formData.cuisine}
              onChange={handleChange}
              disabled={isSubmitting}
            />
          </div>
        </div>

        <div className={styles.row}>
          {/* Servings */}
          <div className={styles.formGroup}>
            <label htmlFor="servings" className={styles.label}>
              Servings
            </label>
            <input
              type="text"
              id="servings"
              name="servings"
              className={styles.input}
              placeholder="e.g., 4 or 4-6"
              value={formData.servings}
              onChange={handleChange}
              disabled={isSubmitting}
            />
          </div>

          {/* Prep Time */}
          <div className={styles.formGroup}>
            <label htmlFor="prepTime" className={styles.label}>
              Prep Time
            </label>
            <input
              type="text"
              id="prepTime"
              name="prepTime"
              className={styles.input}
              placeholder="e.g., 15 minutes"
              value={formData.prepTime}
              onChange={handleChange}
              disabled={isSubmitting}
            />
          </div>

          {/* Cook Time */}
          <div className={styles.formGroup}>
            <label htmlFor="cookTime" className={styles.label}>
              Cook Time
            </label>
            <input
              type="text"
              id="cookTime"
              name="cookTime"
              className={styles.input}
              placeholder="e.g., 30 minutes"
              value={formData.cookTime}
              onChange={handleChange}
              disabled={isSubmitting}
            />
          </div>
        </div>

        {/* Tags */}
        <div className={styles.formGroup}>
          <label htmlFor="tags" className={styles.label}>
            Tags
          </label>
          <input
            type="text"
            id="tags"
            name="tags"
            className={styles.input}
            placeholder="Separate tags with commas, e.g., vegetarian, quick, healthy"
            value={formData.tags}
            onChange={handleChange}
            disabled={isSubmitting}
          />
          <p className={styles.helpText}>
            Separate multiple tags with commas
          </p>
        </div>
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
          disabled={isSubmitting || !formData.title.trim() || !formData.content.trim()}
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
              Saving...
            </>
          ) : (
            'Save Changes'
          )}
        </button>
      </div>
    </form>
  );
}
