import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAdmin, isDenied, ok, fail } from '@/lib/api-guard';
import { getUserCollection } from '@/server/models/user.model';

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * PATCH /api/admin/users/[id]  body: { isApproved: boolean }
 *
 * Approve or revoke approval for a single user. Admin flags are intentionally
 * not editable here — granting admin stays a deliberate out-of-band action
 * (`npm run setup-admin`).
 */
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const gate = await requireAdmin();
    if (isDenied(gate)) return gate.response;

    const { id } = await context.params;
    if (!ObjectId.isValid(id)) {
      return fail(400, 'Invalid user id');
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return fail(400, 'Invalid JSON body');
    }

    const isApproved = (body as { isApproved?: unknown })?.isApproved;
    if (typeof isApproved !== 'boolean') {
      return fail(400, 'isApproved must be a boolean');
    }

    const targetId = new ObjectId(id);

    // Revoking your own approval would lock you out of the admin page that
    // is the only way back in, so block it outright.
    if (!isApproved && id === gate.user.id) {
      return fail(400, 'You cannot revoke your own approval');
    }

    const usersCollection = await getUserCollection();
    const target = await usersCollection.findOne(
      { _id: targetId },
      { projection: { authorization: 1, email: 1 } }
    );

    if (!target) {
      return fail(404, 'User not found');
    }

    // Admins are approved by construction; revoking approval underneath an
    // admin flag would leave the account in an inconsistent state.
    if (!isApproved && target.authorization?.isAdmin === true) {
      return fail(400, 'Cannot revoke approval for an admin account');
    }

    const authorization = isApproved
      ? {
          isApproved: true,
          isAdmin: target.authorization?.isAdmin === true,
          approvedAt: new Date(),
          approvedBy: new ObjectId(gate.user.id),
        }
      : {
          isApproved: false,
          isAdmin: target.authorization?.isAdmin === true,
        };

    const result = await usersCollection.findOneAndUpdate(
      { _id: targetId },
      { $set: { authorization, updatedAt: new Date() } },
      { returnDocument: 'after', projection: { email: 1, name: 1, authorization: 1 } }
    );

    if (!result) {
      return fail(404, 'User not found');
    }

    return ok({
      id,
      email: result.email,
      name: result.name ?? null,
      isApproved: result.authorization?.isApproved === true,
      isAdmin: result.authorization?.isAdmin === true,
      approvedAt: result.authorization?.approvedAt ?? null,
    });
  } catch (error) {
    console.error('Error updating user approval:', error);
    return fail(500, 'Internal server error');
  }
}
