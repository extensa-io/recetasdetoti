import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { Filter, ObjectId } from 'mongodb';
import type { IRecipe } from '@/server/models/recipe.model';
import { RecipePageClient } from '@/components/recipes/RecipePageClient';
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

  // Convert recipe to plain object (remove MongoDB ObjectId)
  const recipeData = {
    ...recipe,
    _id: recipe._id?.toString(),
  } as IRecipe & { _id: string };

  return (
    <div className={styles.container}>
      <nav className={styles.nav}>
        <Link href="/" className={styles.backLink}>
          ← Back to Recipes
        </Link>
      </nav>

      <article className={styles.recipe}>
        <RecipePageClient recipe={recipeData} />
      </article>
    </div>
  );
}
