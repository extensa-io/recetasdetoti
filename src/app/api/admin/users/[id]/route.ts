import { requireAdmin, isDenied, fail } from '@/lib/api-guard';

/**
 * PATCH /api/admin/users/[id]
 *
 * User approval has been retired. Admin access remains an out-of-band
 * authorization and is intentionally not editable over HTTP.
 */
export async function PATCH() {
  const gate = await requireAdmin();
  if (isDenied(gate)) return gate.response;
  return fail(410, 'User approval is no longer required.');
}
