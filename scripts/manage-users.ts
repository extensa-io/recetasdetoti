#!/usr/bin/env tsx

// Environment variables are loaded by the tsx --env-file flag.
//
// Usage:
//   tsx --env-file=.env scripts/manage-users.ts --approve a@b.com,c@d.com
//   tsx --env-file=.env scripts/manage-users.ts --revoke a@b.com
//   tsx --env-file=.env scripts/manage-users.ts --delete a@b.com
//
// Deletes cascade to the NextAuth `accounts` and `sessions` collections so a
// removed user cannot be resurrected from an orphaned account record.
import { ObjectId } from 'mongodb';
import { getDb } from '../src/lib/mongodb';
import { getUserCollection } from '../src/server/models/user.model';

function parseEmails(flag: string): string[] {
  const index = process.argv.indexOf(flag);
  if (index === -1) return [];
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) {
    throw new Error(`${flag} requires a comma-separated list of emails`);
  }
  return value
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

async function setApproval(emails: string[], isApproved: boolean) {
  if (emails.length === 0) return;

  const userCollection = await getUserCollection();

  for (const email of emails) {
    const user = await userCollection.findOne({ email });
    if (!user) {
      console.log(`  skip    ${email} (not found)`);
      continue;
    }

    const authorization = isApproved
      ? {
          isApproved: true,
          isAdmin: user.authorization?.isAdmin === true,
          approvedAt: new Date(),
        }
      : { isApproved: false, isAdmin: user.authorization?.isAdmin === true };

    await userCollection.updateOne(
      { _id: user._id },
      { $set: { authorization, updatedAt: new Date() } }
    );
    console.log(`  ${isApproved ? 'approve' : 'revoke '} ${email}`);
  }
}

async function deleteUsers(emails: string[]) {
  if (emails.length === 0) return;

  const db = await getDb();
  const userCollection = await getUserCollection();

  for (const email of emails) {
    const user = await userCollection.findOne({ email });
    if (!user) {
      console.log(`  skip    ${email} (not found)`);
      continue;
    }

    const userId = user._id as ObjectId;
    const accounts = await db.collection('accounts').deleteMany({ userId });
    const sessions = await db.collection('sessions').deleteMany({ userId });
    await userCollection.deleteOne({ _id: userId });

    console.log(
      `  delete  ${email} (accounts: ${accounts.deletedCount}, sessions: ${sessions.deletedCount})`
    );
  }
}

async function main() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not defined in environment variables');
  }

  const toApprove = parseEmails('--approve');
  const toRevoke = parseEmails('--revoke');
  const toDelete = parseEmails('--delete');

  if (toApprove.length + toRevoke.length + toDelete.length === 0) {
    throw new Error('Nothing to do. Pass --approve, --revoke, or --delete.');
  }

  const overlap = toDelete.filter((email) => toApprove.includes(email));
  if (overlap.length > 0) {
    throw new Error(`Cannot approve and delete the same user: ${overlap.join(', ')}`);
  }

  console.log(`Database: ${process.env.MONGODB_DATABASE}\n`);

  // Delete first so a stale duplicate cannot be approved by accident.
  await deleteUsers(toDelete);
  await setApproval(toRevoke, false);
  await setApproval(toApprove, true);

  console.log('\nDone.');
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Error managing users:', error.message ?? error);
    process.exit(1);
  });
