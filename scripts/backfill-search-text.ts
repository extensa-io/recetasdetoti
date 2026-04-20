#!/usr/bin/env tsx

import { getDb } from '../src/lib/mongodb';

function generateSearchText(title: string, content: string): string {
  const combined = `${title}\n${content}`;
  return combined
    .replace(/#{1,6}\s+/g, '')
    .replace(/\*{1,2}(.*?)\*{1,2}/g, '$1')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .replace(/[-*+]\s+/g, '')
    .replace(/\d+\.\s+/g, '')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

async function backfillSearchText() {
  const db = await getDb();
  const recipes = db.collection('recipes');

  const cursor = recipes.find(
    { searchText: { $exists: false } },
    { projection: { _id: 1, title: 1, content: 1 } }
  );

  const docs = await cursor.toArray();

  if (docs.length === 0) {
    console.log('All recipes already have searchText — nothing to do.');
    process.exit(0);
  }

  console.log(`Backfilling searchText for ${docs.length} recipe(s)...`);

  let updated = 0;
  let errors = 0;

  for (const doc of docs) {
    try {
      const searchText = generateSearchText(doc.title ?? '', doc.content ?? '');
      await recipes.updateOne(
        { _id: doc._id },
        { $set: { searchText } }
      );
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
