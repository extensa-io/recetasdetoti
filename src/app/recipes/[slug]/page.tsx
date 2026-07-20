import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { Filter, ObjectId } from 'mongodb';
import type { IRecipe } from '@/server/models/recipe.model';
import { RecipePageClient } from '@/components/recipes/RecipePageClient';
import styles from './page.module.css';

interface RecipePageProps {
  params: Promise<{
    slug: string;
  }>;
}

export default async function RecipePage({ params }: RecipePageProps) {
  const session = await auth();

  if (!session || (session.user as any)?.authorization?.isApproved !== true) {
    redirect('/');
  }

  // Await params before using (Next.js 15 requirement)
  const { slug } = await params;

  // Fetch recipe by slug (drop the large embedding vector — unused here)
  const recipesCollection = await getRecipeCollection();
  const recipe = await recipesCollection.findOne(
    { slug } as Filter<IRecipe>,
    { projection: { 'embedding.vector': 0 } }
  );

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

  // Convert to a plain object for the Client Component: stringify ObjectId
  // fields and drop the embedding vector (unused on the client, and large).
  const { embedding, ...recipeRest } = recipe;
  const recipeData = {
    ...recipeRest,
    _id: recipe._id?.toString(),
    createdBy: recipe.createdBy?.toString(),
  } as unknown as IRecipe & { _id: string };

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
