import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { Filter } from 'mongodb';
import type { IRecipe } from '@/server/models/recipe.model';
import { recordRecipeView } from '@/server/models/user.model';
import { RecipePageClient } from '@/components/recipes/RecipePageClient';
import { pickSearchContext, hasSearchContext, buildResultsHref } from '@/lib/search-params';
import styles from './page.module.css';

interface RecipePageProps {
  params: Promise<{
    slug: string;
  }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function RecipePage({ params, searchParams }: RecipePageProps) {
  const session = await auth();

  if (!session || (session.user as any)?.authorization?.isApproved !== true) {
    redirect('/');
  }

  // Await params before using (Next.js 15 requirement)
  const { slug } = await params;

  // Where this recipe was opened from. Rebuilt from an allowlist rather than
  // forwarded verbatim, and only ever used as the query portion of `/`, so it
  // cannot be turned into a redirect to somewhere else.
  const searchContext = pickSearchContext(await searchParams);
  const cameFromResults = hasSearchContext(searchContext);
  const backHref = buildResultsHref(searchContext);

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
          <p>The recipe you&apos;re looking for doesn&apos;t exist.</p>
          <Link href={backHref} className={styles.backLink}>
            {cameFromResults ? '← Back to results' : '← Back to Recipes'}
          </Link>
        </div>
      </div>
    );
  }

  // Opening a recipe is what populates the "Recently opened" band on the home
  // page. Failures are swallowed: this is a convenience list, never a reason to
  // fail the page the user actually asked for.
  const viewerEmail = session.user?.email;
  if (viewerEmail && recipe._id) {
    try {
      await recordRecipeView(viewerEmail, recipe._id);
    } catch (error) {
      console.error('Error recording recipe view:', error);
    }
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
        <Link href={backHref} className={styles.backLink}>
          {cameFromResults ? '← Back to results' : '← Back to Recipes'}
        </Link>
      </nav>

      <article className={styles.recipe}>
        <RecipePageClient recipe={recipeData} />
      </article>
    </div>
  );
}
