import { requireAdmin, isDenied, ok, fail } from '@/lib/api-guard';
import { getUserCollection } from '@/server/models/user.model';

/**
 * GET /api/admin/users
 *
 * List registered Google accounts. `isApproved` is returned as a legacy field;
 * cookbook access is open to all authenticated accounts.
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
        isApproved: true,
        isAdmin: user.authorization?.isAdmin === true,
        approvedAt: user.authorization?.approvedAt ?? null,
        createdAt: user.createdAt ?? null,
        isSelf: user._id!.toString() === gate.user.id,
      }))
      .sort((a, b) => {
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
