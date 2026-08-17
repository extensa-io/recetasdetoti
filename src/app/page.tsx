export const dynamic = 'force-dynamic';

import { auth } from '@/auth';
import { SignInButton } from '@/components/auth/SignInButton';
import { RecipesView } from '@/components/recipes/RecipesView';
import { listRecipes } from '@/server/models/recipe.model';
import styles from './page.module.css';

export default async function Home() {
  const session = await auth();

  // Signed-out visitors get a bare landing page: mark, name, one line of
  // description, and the Google button. No nav bar, since the only action
  // available is signing in.
  if (!session) {
    return (
      <main className={styles.main}>
        <div className={styles.hero}>
          <div className={styles.heroContent}>
            <img src="/icon-192.png" alt="" className={styles.heroMark} />
            <h1 className={styles.heroTitle}>Las Recetas de Toti</h1>
            <p className={styles.heroSubtitle}>
              A private family recipe collection, with search and a cooking assistant.
            </p>
            <p className={styles.heroTagline}>Lo mío es el fútbol y la buena mesa.</p>
            <div className={styles.heroAction}>
              <SignInButton />
            </div>
            <p className={styles.heroNote}>Invite only. New accounts need approval.</p>
          </div>
        </div>
      </main>
    );
  }

  // Query the browse list here rather than fetching it from the client after
  // hydration: the list is the whole page, so this removes a request waterfall
  // and renders recipes even if client JS never runs.
  const recipes = await listRecipes();

  return (
    <main className={styles.main}>
      {/* Navigation Bar */}
      <nav className={styles.nav}>
        <div className={styles.navContainer}>
          <h2 className={styles.navTitle}>Las Recetas de Toti</h2>
          <SignInButton />
        </div>
      </nav>

      <div className={styles.recipesView}>
        <div className={styles.recipesContainer}>
          <h1 className={styles.recipesTitle}>Recipes</h1>
          <RecipesView initialRecipes={recipes} />
        </div>
      </div>
    </main>
  );
}