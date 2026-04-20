import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { getRecipeCollection } from '@/server/models/recipe.model';

/**
 * POST /api/admin/migrate-language
 * Sets language: 'en' on all recipe documents that have no language field.
 * Admin-only.
 */
export async function POST() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }
  const isAdmin = (session.user as any)?.authorization?.isAdmin === true;
  if (!isAdmin) {
    return NextResponse.json({ success: false, error: 'Admin access required' }, { status: 403 });
  }

  try {
    const collection = await getRecipeCollection();
    const result = await collection.updateMany(
      { language: { $exists: false } },
      { $set: { language: 'en' } }
    );

    return NextResponse.json({
      success: true,
      data: {
        matched: result.matchedCount,
        modified: result.modifiedCount,
      },
    });
  } catch (error) {
    console.error('Language migration error:', error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Migration failed' },
      { status: 500 }
    );
  }
}
