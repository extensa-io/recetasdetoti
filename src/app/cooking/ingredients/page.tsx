import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { CookingIngredients } from '@/components/recipes/CookingIngredients';
import styles from './page.module.css';

export default async function CookingIngredientsPage() {
  const session = await auth();

  if (
    !session ||
    (session.user as { authorization?: { isApproved?: boolean } })
      ?.authorization?.isApproved !== true
  ) {
    redirect('/');
  }

  return (
    <div className={styles.container}>
      <nav className={styles.nav}>
        <Link href="/" className={styles.backLink}>
          ← Back to Recipes
        </Link>
      </nav>
      <CookingIngredients />
    </div>
  );
}
