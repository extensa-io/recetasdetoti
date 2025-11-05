import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { SignInButton } from '@/components/auth/SignInButton';
import { SearchBar } from '@/components/recipes/SearchBar';
import { RecipeList } from '@/components/recipes/RecipeList';
import styles from './page.module.css';

export default async function Home() {
  const session = await getServerSession(authOptions);

  return (
    <main className={styles.main}>
      {/* Navigation Bar */}
      <nav className={styles.nav}>
        <div className={styles.navContainer}>
          <h2 className={styles.navTitle}>Las Recetas de Toti</h2>
          <SignInButton />
        </div>
      </nav>

      {session ? (
        /* Authenticated View - Recipes */
        <div className={styles.recipesView}>
          <div className={styles.recipesContainer}>
            <h1 className={styles.recipesTitle}>Recipes</h1>
            <SearchBar />
            <RecipeList />
          </div>
        </div>
      ) : (
        /* Unauthenticated View - Landing Page */
        <div className={styles.hero}>
          <div className={styles.heroContent}>
            <h1 className={styles.heroTitle}>
              Las Recetas de Toti
            </h1>
            <p className={styles.heroSubtitle}>
              Advanced Recipe Management with AI
            </p>

            {/* Features */}
            <div className={styles.features}>
              <div className={styles.featureCard}>
                <h2 className={`${styles.featureTitle} ${styles.featureTitlePrimary}`}>🔍 Full-Text Search</h2>
                <p className={styles.featureDescription}>Find recipes instantly with powerful search</p>
              </div>
              <div className={styles.featureCard}>
                <h2 className={`${styles.featureTitle} ${styles.featureTitleSecondary}`}>🧠 Vector Search</h2>
                <p className={styles.featureDescription}>Discover similar recipes using AI</p>
              </div>
              <div className={styles.featureCard}>
                <h2 className={`${styles.featureTitle} ${styles.featureTitleAccent}`}>🤖 AI Agent</h2>
                <p className={styles.featureDescription}>Get personalized cooking assistance</p>
              </div>
            </div>

            {/* Call to Action */}
            <div className={styles.cta}>
              <p className={styles.ctaText}>
                Sign in to start exploring recipes and AI-powered cooking assistance
              </p>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}