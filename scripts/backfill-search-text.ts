#!/usr/bin/env tsx

/**
 * Regenerates searchText for every recipe in the database.
 *
 * Run whenever the buildSearchText logic changes (e.g. new keyword enrichments).
 *
 *   tsx --env-file=.env scripts/backfill-search-text.ts
 */

import { getDb } from '../src/lib/mongodb';
import { buildSearchText } from '../src/lib/search-text';

async function backfillSearchText() {
  const db = await getDb();
  const recipes = db.collection('recipes');

  const docs = await recipes
    .find(
      {},
      {
        projection: {
          _id: 1,
          title: 1,
          content: 1,
          originalContent: 1,
          bilingualData: 1,
        },
      }
    )
    .toArray();

  console.log(`Regenerating searchText for ${docs.length} recipe(s)...`);

  let updated = 0;
  let errors = 0;

  for (const doc of docs) {
    try {
      const searchText = buildSearchText(doc.title ?? '', doc.content ?? '', {
        originalContent: doc.originalContent,
        bilingualData: doc.bilingualData,
      });
      await recipes.updateOne({ _id: doc._id }, { $set: { searchText } });
      console.log(`  ✓ ${doc.title}`);
      updated++;
    } catch (err) {
      console.error(`  ✗ ${doc.title}:`, err);
      errors++;
    }
  }

  console.log(`\nDone. Updated: ${updated}, Errors: ${errors}`);
  process.exit(errors > 0 ? 1 : 0);
}

backfillSearchText();
