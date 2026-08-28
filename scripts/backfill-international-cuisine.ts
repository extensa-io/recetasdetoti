#!/usr/bin/env tsx

/**
 * Sets `cuisine: 'International'` on every recipe that has no cuisine.
 *
 * Recipes created before "International" existed as an option stored `null`
 * (or nothing at all) when the extraction step could not identify a regional
 * origin. "International" is now the explicit value for that case, so the
 * filter and the embedding card have something to work with.
 *
 *   tsx --env-file=.env scripts/backfill-international-cuisine.ts --dry-run
 *   tsx --env-file=.env scripts/backfill-international-cuisine.ts
 *
 * Cuisine is part of the embedding card, so run `npm run reembed-recipes`
 * afterwards to rebuild the vectors of the affected recipes.
 *
 * Safety properties:
 *  - copies `recipes` to a timestamped backup collection first, and aborts if
 *    the copy does not match the source count
 *  - idempotent: a recipe that already has any cuisine is never touched, so the
 *    script is safely re-runnable
 *  - titles, content, and every other field are left alone
 */

import { getDb } from '../src/lib/mongodb';

const dryRun = process.argv.includes('--dry-run');

const MISSING_CUISINE = {
  $or: [
    { cuisine: { $exists: false } },
    { cuisine: null },
    { cuisine: '' },
  ],
};

async function backup(db: Awaited<ReturnType<typeof getDb>>): Promise<string> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const name = `recipes_backup_${stamp}`;

  const source = db.collection('recipes');
  const sourceCount = await source.countDocuments({});

  await source.aggregate([{ $out: name }]).toArray();

  const backupCount = await db.collection(name).countDocuments({});
  if (backupCount !== sourceCount) {
    throw new Error(`Backup verification failed: ${backupCount} docs copied, expected ${sourceCount}`);
  }

  console.log(`Backup: ${name} (${backupCount} documents verified)\n`);
  return name;
}

async function backfill(): Promise<number> {
  const db = await getDb();
  const recipes = db.collection('recipes');

  const total = await recipes.countDocuments({});
  const affected = await recipes
    .find(MISSING_CUISINE, { projection: { _id: 1, slug: 1, title: 1 } })
    .toArray();

  console.log(`${total} recipes total`);
  console.log(`  ${affected.length} with no cuisine\n`);

  if (affected.length === 0) return 0;

  for (const doc of affected as any[]) {
    console.log(`  → ${doc.title} (${doc.slug})`);
  }
  console.log();

  if (dryRun) {
    console.log(`DRY RUN: would set cuisine='International' on ${affected.length} recipe(s).`);
    return affected.length;
  }

  await backup(db);

  const result = await recipes.updateMany(MISSING_CUISINE, {
    $set: { cuisine: 'International', updatedAt: new Date() },
  });

  console.log(`Updated ${result.modifiedCount} recipe(s).`);
  console.log('Run `npm run reembed-recipes` to rebuild the affected vectors.');
  return result.modifiedCount;
}

backfill()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Backfill failed:', err);
    process.exit(1);
  });
