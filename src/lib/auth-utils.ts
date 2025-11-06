import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { getUserCollection } from '@/server/models/user.model';

/**
 * Check if the current user is an admin
 * @returns Promise<boolean> - true if user is admin, false otherwise
 */
export async function isCurrentUserAdmin(): Promise<boolean> {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user?.email) {
      return false;
    }

    const usersCollection = await getUserCollection();
    const user = await usersCollection.findOne({ email: session.user.email });

    return user?.authorization?.isAdmin === true;
  } catch (error) {
    console.error('Error checking admin status:', error);
    return false;
  }
}

/**
 * Get the admin status for a specific email
 * @param email - User email to check
 * @returns Promise<boolean> - true if user is admin, false otherwise
 */
export async function isUserAdmin(email: string): Promise<boolean> {
  try {
    const usersCollection = await getUserCollection();
    const user = await usersCollection.findOne({ email });

    return user?.authorization?.isAdmin === true;
  } catch (error) {
    console.error('Error checking admin status:', error);
    return false;
  }
}

/**
 * Require admin access - throws error if user is not admin
 * Use this in API routes to protect admin-only endpoints
 */
export async function requireAdmin(): Promise<void> {
  const isAdmin = await isCurrentUserAdmin();

  if (!isAdmin) {
    throw new Error('Admin access required');
  }
}
