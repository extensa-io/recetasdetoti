import { requireAdmin, isDenied, ok, fail } from '@/lib/api-guard';
import { getUserCollection } from '@/server/models/user.model';

/**
 * GET /api/admin/users
 *
 * List every user with their approval state. Pending users (no `authorization`
 * document, or `isApproved !== true`) sort first so the approval queue is the
 * first thing an admin sees.
 */
export async function GET() {
  try {
    const gate = await requireAdmin();
    if (isDenied(gate)) return gate.response;

    const usersCollection = await getUserCollection();
    const users = await usersCollection
      .find(
        {},
        {
          projection: {
            email: 1,
            name: 1,
            image: 1,
            authorization: 1,
            createdAt: 1,
          },
        }
      )
      .toArray();

    const data = users
      .map((user) => ({
        id: user._id!.toString(),
        email: user.email,
        name: user.name ?? null,
        image: user.image ?? null,
        isApproved: user.authorization?.isApproved === true,
        isAdmin: user.authorization?.isAdmin === true,
        approvedAt: user.authorization?.approvedAt ?? null,
        createdAt: user.createdAt ?? null,
        isSelf: user._id!.toString() === gate.user.id,
      }))
      .sort((a, b) => {
        // Pending first, then newest-known first within each group.
        if (a.isApproved !== b.isApproved) return a.isApproved ? 1 : -1;
        const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return bTime - aTime;
      });

    return ok(data);
  } catch (error) {
    console.error('Error listing users:', error);
    return fail(500, 'Internal server error');
  }
}
