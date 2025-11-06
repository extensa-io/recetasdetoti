import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { redirect } from 'next/navigation';
import { SignInButton } from '@/components/auth/SignInButton';
import { NewRecipeForm } from '@/components/recipes/NewRecipeForm';
import styles from './page.module.css';

export default async function NewRecipePage() {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect('/');
  }

  // Check if user is admin
  const isAdmin = (session.user as any)?.authorization?.isAdmin === true;

  if (!isAdmin) {
    redirect('/');
  }

  return (
    <main className={styles.main}>
      {/* Navigation Bar */}
      <nav className={styles.nav}>
        <div className={styles.navContainer}>
          <h2 className={styles.navTitle}>Las Recetas de Toti</h2>
          <SignInButton />
        </div>
      </nav>

      <div className={styles.container}>
        <div className={styles.content}>
          <h1 className={styles.title}>Add New Recipe</h1>
          <p className={styles.subtitle}>
            Paste your recipe text below. Our AI will validate and format it automatically.
          </p>
          <NewRecipeForm />
        </div>
      </div>
    </main>
  );
}
