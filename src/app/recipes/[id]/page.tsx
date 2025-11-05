import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { ObjectId, Filter } from 'mongodb';
import type { IRecipe } from '@/server/models/recipe.model';
import styles from './page.module.css';

interface RecipePageProps {
  params: {
    id: string;
  };
}

export default async function RecipePage({ params }: RecipePageProps) {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect('/');
  }

  // Validate ObjectId
  if (!ObjectId.isValid(params.id)) {
    return (
      <div className={styles.container}>
        <div className={styles.error}>
          <h1>Invalid Recipe ID</h1>
          <Link href="/" className={styles.backLink}>← Back to Recipes</Link>
        </div>
      </div>
    );
  }

  // Fetch recipe
  const recipesCollection = await getRecipeCollection();
  const recipe = await recipesCollection.findOne({
    _id: new ObjectId(params.id)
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
          <h1 className={styles.title}>{recipe.title}</h1>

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
          <div className={styles.markdown}>
            {recipe.content.split('\n').map((line, index) => {
              // Simple markdown rendering
              if (line.startsWith('# ')) {
                return <h2 key={index} className={styles.h2}>{line.slice(2)}</h2>;
              }
              if (line.startsWith('## ')) {
                return <h3 key={index} className={styles.h3}>{line.slice(3)}</h3>;
              }
              if (line.startsWith('### ')) {
                return <h4 key={index} className={styles.h4}>{line.slice(4)}</h4>;
              }
              if (line.startsWith('- ') || line.startsWith('* ')) {
                return <li key={index} className={styles.li}>{line.slice(2)}</li>;
              }
              if (line.trim() === '') {
                return <br key={index} />;
              }
              return <p key={index} className={styles.p}>{line}</p>;
            })}
          </div>
        </div>

        {recipe.embedding && (
          <footer className={styles.footer}>
            <p className={styles.embeddingInfo}>
              Embeddings: {recipe.embedding.model} • Generated {new Date(recipe.embedding.createdAt).toLocaleDateString()}
            </p>
          </footer>
        )}
      </article>
    </div>
  );
}
