#!/usr/bin/env tsx

// Environment variables are loaded by the tsx --env-file flag.
// Usage: tsx --env-file=.env scripts/list-users.ts [--all]
import { getUserCollection } from '../src/server/models/user.model';

async function listUsers() {
  const showAll = process.argv.includes('--all');

  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not defined in environment variables');
  }

  const userCollection = await getUserCollection();
  const filter = showAll ? {} : { 'authorization.isApproved': { $ne: true } };

  const users = await userCollection
    .find(filter, { projection: { email: 1, name: 1, authorization: 1, createdAt: 1 } })
    .sort({ createdAt: -1 })
    .toArray();

  if (users.length === 0) {
    console.log(showAll ? 'No users found.' : 'No users are waiting for approval.');
    return;
  }

  console.log(`${users.length} ${showAll ? 'user(s)' : 'user(s) pending approval'}:\n`);
  console.table(
    users.map((user) => ({
      email: user.email,
      name: user.name ?? '',
      approved: user.authorization?.isApproved === true,
      admin: user.authorization?.isAdmin === true,
      created: user.createdAt ? new Date(user.createdAt).toISOString().slice(0, 10) : '',
    }))
  );
}

listUsers()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Error listing users:', error);
    process.exit(1);
  });
