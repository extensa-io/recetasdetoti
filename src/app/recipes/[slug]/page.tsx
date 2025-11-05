import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { Filter } from 'mongodb';
import type { IRecipe } from '@/server/models/recipe.model';
import { RecipeContent } from '@/components/recipes/RecipeContent';
import styles from './page.module.css';

interface RecipePageProps {
  params: {
    slug: string;
  };
}

export default async function RecipePage({ params }: RecipePageProps) {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect('/');
  }

  // Await params before using (Next.js 15 requirement)
  const { slug } = await params;

  // Fetch recipe by slug
  const recipesCollection = await getRecipeCollection();
  const recipe = await recipesCollection.findOne({
    slug
  } as Filter<IRecipe>);

  if (!recipe) {
    return (
      <div className={styles.container}>
        <div className={styles.error}>
          <h1>Recipe Not Found</h1>
          <p>The recipe you're looking for doesn't exist.</p>
          <Link href="/" className={styles.backLink}>← Back to Recipes</Link>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <nav className={styles.nav}>
        <Link href="/" className={styles.backLink}>
          ← Back to Recipes
        </Link>
      </nav>

      <article className={styles.recipe}>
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
          </div>
        </header>

        <div className={styles.content}>
          <RecipeContent slug={recipe.slug} content={recipe.content} />
        </div>
      </article>
    </div>
  );
}
