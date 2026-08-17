#!/usr/bin/env tsx

/**
 * Re-embeds every recipe with the current EMBEDDING_MODEL / EMBEDDING_DIMENSIONS
 * and rebuilds the Atlas Vector Search index to match.
 *
 * Needed whenever the embedding model, its output dimension, or the recipe card
 * built by `buildEmbeddingText` changes.
 *
 *   tsx --env-file=.env scripts/reembed-recipes.ts --dry-run   # inspect cards only
 *   tsx --env-file=.env scripts/reembed-recipes.ts             # re-embed + rebuild index
 *   tsx --env-file=.env scripts/reembed-recipes.ts --skip-index
 *
 * IMPORTANT — ordering and downtime. Vectors are written first, then the index is
 * dropped and recreated. Between those two steps the stored vectors no longer
 * match the live index's numDimensions, so hybrid search degrades (the vector
 * sub-pipeline returns nothing useful) until the new index finishes building.
 * On a corpus of this size that window is a few minutes. There is no way to
 * avoid it without dual-writing to a second vector field.
 */

import { getDb } from '../src/lib/mongodb';
import { buildEmbeddingText } from '../src/lib/embedding-text';
import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_MODEL,
  EmbeddingService,
} from '../src/server/services/embedding.service';

const VECTOR_INDEX = 'recipe_vector_index';
/** Voyage accepts 128 inputs per request; 64 keeps us clear of token limits too. */
const BATCH_SIZE = 64;

const dryRun = process.argv.includes('--dry-run');
const skipIndex = process.argv.includes('--skip-index');

async function reembedRecipes() {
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
          cuisine: 1,
          difficulty: 1,
          servings: 1,
          prepTime: 1,
          cookTime: 1,
          originalContent: 1,
          bilingualData: 1,
        },
      }
    )
    .toArray();

  console.log(`Found ${docs.length} recipe(s).`);
  console.log(`Model: ${EMBEDDING_MODEL} @ ${EMBEDDING_DIMENSIONS} dims\n`);

  const cards = docs.map((doc) => ({
    id: doc._id,
    title: doc.title as string,
    card: buildEmbeddingText({
      title: doc.title ?? '',
      content: doc.content ?? '',
      cuisine: doc.cuisine,
      difficulty: doc.difficulty,
      servings: doc.servings,
      prepTime: doc.prepTime,
      cookTime: doc.cookTime,
      originalContent: doc.originalContent,
      bilingualData: doc.bilingualData,
    }),
  }));

  if (dryRun) {
    for (const { title, card } of cards) {
      console.log(`──── ${title} ${'─'.repeat(Math.max(0, 60 - title.length))}`);
      console.log(card);
      console.log();
    }
    const avg = Math.round(cards.reduce((n, c) => n + c.card.length, 0) / (cards.length || 1));
    console.log(`Dry run. ${cards.length} card(s), average ${avg} chars. Nothing written.`);
    return 0;
  }

  const service = new EmbeddingService();
  let updated = 0;
  let errors = 0;

  for (let i = 0; i < cards.length; i += BATCH_SIZE) {
    const batch = cards.slice(i, i + BATCH_SIZE);
    const batchNumber = Math.floor(i / BATCH_SIZE) + 1;
    const batchCount = Math.ceil(cards.length / BATCH_SIZE);
    console.log(`Embedding batch ${batchNumber}/${batchCount} (${batch.length} recipes)...`);

    try {
      const { embeddings, totalTokens } = await service.generateBatchEmbeddings(
        batch.map((b) => b.card),
        'document'
      );

      if (embeddings.length !== batch.length) {
        throw new Error(`Expected ${batch.length} embeddings, got ${embeddings.length}`);
      }

      const createdAt = new Date();
      const operations = batch.map((item, index) => {
        const vector = embeddings[index];
        if (vector.length !== EMBEDDING_DIMENSIONS) {
          throw new Error(
            `${item.title}: expected ${EMBEDDING_DIMENSIONS} dims, got ${vector.length}`
          );
        }
        return {
          updateOne: {
            filter: { _id: item.id },
            update: {
              $set: {
                embedding: { vector, model: EMBEDDING_MODEL, createdAt },
                updatedAt: createdAt,
              },
            },
          },
        };
      });

      const result = await recipes.bulkWrite(operations);
      updated += result.modifiedCount;
      console.log(`  ✓ ${result.modifiedCount} updated (${totalTokens} tokens)`);
    } catch (err) {
      errors++;
      console.error(`  ✗ batch ${batchNumber} failed:`, err instanceof Error ? err.message : err);
    }
  }

  console.log(`\nRe-embedded ${updated}/${docs.length} recipe(s). Failed batches: ${errors}`);

  if (errors > 0) {
    console.error('\nNot rebuilding the vector index while batches are failing.');
    console.error('Fix the errors above and re-run; the script is idempotent.');
    return 1;
  }

  if (skipIndex) {
    console.log(`\n--skip-index set. Rebuild ${VECTOR_INDEX} manually at ${EMBEDDING_DIMENSIONS} dims.`);
    return 0;
  }

  console.log(`\nRebuilding ${VECTOR_INDEX} at ${EMBEDDING_DIMENSIONS} dims...`);
  try {
    await recipes.dropSearchIndex(VECTOR_INDEX);
    console.log('  ✓ old index dropped');
  } catch (err: any) {
    if (err.codeName === 'IndexNotFound' || err.message?.includes('not found')) {
      console.log('  ℹ️  no existing index to drop');
    } else {
      throw err;
    }
  }

  await recipes.createSearchIndex({
    name: VECTOR_INDEX,
    type: 'vectorSearch',
    definition: {
      fields: [
        {
          type: 'vector',
          path: 'embedding.vector',
          numDimensions: EMBEDDING_DIMENSIONS,
          similarity: 'cosine',
        },
      ],
    },
  });

  console.log('  ✓ index created (builds asynchronously)');
  console.log('\nSearch stays degraded until the index reports READY in the Atlas UI.');
  return 0;
}

reembedRecipes()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error('\nRe-embed failed:', err);
    process.exit(1);
  });
