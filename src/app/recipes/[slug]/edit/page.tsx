import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth-config';
import { getRecipeCollection } from '@/server/models/recipe.model';
import { EditRecipeForm } from '@/components/recipes/EditRecipeForm';
import { Filter } from 'mongodb';
import type { IRecipe } from '@/server/models/recipe.model';

interface EditRecipePageProps {
  params: {
    slug: string;
  };
}

export default async function EditRecipePage({ params }: EditRecipePageProps) {
  // Check authentication and admin status
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    redirect('/auth/signin');
  }

  const isAdmin = (session.user as any)?.authorization?.isAdmin === true;
  if (!isAdmin) {
    redirect('/');
  }

  // Await params (Next.js 15 requirement)
  const { slug } = await params;

  // Fetch recipe
  const recipesCollection = await getRecipeCollection();
  const recipe = await recipesCollection.findOne({
    slug
  } as Filter<IRecipe>);

  if (!recipe) {
    redirect('/');
  }

  // Prepare recipe data for form (exclude embedding vector)
  const recipeData = {
    _id: recipe._id?.toString(),
    slug: recipe.slug,
    title: recipe.title,
    content: recipe.content,
    difficulty: recipe.difficulty || '',
    cuisine: recipe.cuisine || '',
    tags: recipe.tags || [],
    servings: recipe.servings || '',
    prepTime: recipe.prepTime || '',
    cookTime: recipe.cookTime || '',
  };

  return (
    <div style={{
      maxWidth: '900px',
      margin: '0 auto',
      padding: '2rem 1rem',
    }}>
      <h1 style={{
        fontSize: '2rem',
        fontWeight: 'bold',
        marginBottom: '2rem',
        color: '#3B2F2F',
      }}>
        Edit Recipe
      </h1>
      <EditRecipeForm recipe={recipeData} />
    </div>
  );
}
