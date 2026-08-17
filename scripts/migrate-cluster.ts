/**
 * Migrates all data from MONGODB_URI (old cluster) to MONGODB_URI_2 (new cluster).
 *
 * Run with:
 *   tsx --env-file=.env scripts/migrate-cluster.ts
 *
 * After a successful run:
 *   1. Set MONGODB_URI=<value of MONGODB_URI_2> in Vercel env vars
 *   2. Remove MONGODB_URI_2
 *   3. Redeploy
 */

import { MongoClient } from 'mongodb';
import { EMBEDDING_DIMENSIONS } from '../src/server/services/embedding.service';

const OLD_URI  = process.env.MONGODB_URI;
const NEW_URI  = process.env.MONGODB_URI_2;
const DB_NAME  = process.env.MONGODB_DATABASE || 'recetas-de-toti';
const BATCH    = 500;

const COLLECTIONS = [
  'recipes',
  'users',
  'accounts',
  'sessions',
  'verification_tokens',
  'user_recipe_progress',
  'cooking_history',
  'searchlogs',
];

async function migrate() {
  if (!OLD_URI) { console.error('❌  MONGODB_URI is not set'); process.exit(1); }
  if (!NEW_URI) { console.error('❌  MONGODB_URI_2 is not set'); process.exit(1); }

  console.log(`\nMigrating database "${DB_NAME}"\n`);

  const oldClient = new MongoClient(OLD_URI);
  const newClient = new MongoClient(NEW_URI);

  try {
    await Promise.all([oldClient.connect(), newClient.connect()]);
    console.log('✓ Connected to both clusters\n');

    const oldDb = oldClient.db(DB_NAME);
    const newDb = newClient.db(DB_NAME);

    // ── copy collections ──────────────────────────────────────────────────────

    for (const name of COLLECTIONS) {
      const src  = oldDb.collection(name);
      const dest = newDb.collection(name);

      const total = await src.countDocuments();
      if (total === 0) {
        console.log(`  ${name}: empty, skipped`);
        continue;
      }

      let copied = 0;
      let skipped = 0;
      process.stdout.write(`  ${name}: 0 / ${total}`);

      const cursor = src.find({});
      let batch: any[] = [];

      for await (const doc of cursor) {
        batch.push(doc);

        if (batch.length === BATCH) {
          const result = await dest
            .insertMany(batch, { ordered: false })
            .catch((err: any) => {
              // E11000 = duplicate key — doc already exists, safe to skip
              if (err.code === 11000) return err.result ?? { insertedCount: 0 };
              throw err;
            });
          copied  += result.insertedCount ?? 0;
          skipped += batch.length - (result.insertedCount ?? 0);
          batch = [];
          process.stdout.write(`\r  ${name}: ${copied} / ${total}`);
        }
      }

      // flush remaining
      if (batch.length > 0) {
        const result = await dest
          .insertMany(batch, { ordered: false })
          .catch((err: any) => {
            if (err.code === 11000) return err.result ?? { insertedCount: 0 };
            throw err;
          });
        copied  += result.insertedCount ?? 0;
        skipped += batch.length - (result.insertedCount ?? 0);
      }

      const note = skipped > 0 ? ` (${skipped} already existed, skipped)` : '';
      console.log(`\r  ${name}: ${copied} copied${note}`);
    }

    // ── standard indexes ──────────────────────────────────────────────────────

    console.log('\nCreating standard indexes...');

    const recipes   = newDb.collection('recipes');
    const progress  = newDb.collection('user_recipe_progress');
    const users     = newDb.collection('users');
    const accounts  = newDb.collection('accounts');
    const sessions  = newDb.collection('sessions');
    const tokens    = newDb.collection('verification_tokens');
    const logs      = newDb.collection('searchlogs');

    await recipes.createIndex({ slug: 1 },                                    { name: 'slug_index', unique: true });
    await recipes.createIndex({ title: 'text', content: 'text', searchText: 'text' }, { name: 'text_search_index' });
    await recipes.createIndex({ cuisine: 1, difficulty: 1 },                  { name: 'cuisine_difficulty_index' });
    await recipes.createIndex({ tags: 1 },                                    { name: 'tags_index' });
    await recipes.createIndex({ createdAt: -1 },                              { name: 'created_at_index' });
    await recipes.createIndex({ rating: -1 },                                 { name: 'rating_index' });

    await progress.createIndex({ userId: 1, recipeId: 1 }, { name: 'user_recipe_index', unique: true });
    await progress.createIndex({ userId: 1 },              { name: 'user_id_index' });

    await users.createIndex({ email: 1 },                          { name: 'email_index', unique: true });
    await users.createIndex({ 'authorization.isApproved': 1 },    { name: 'authorization_approved_index' });

    await accounts.createIndex({ provider: 1, providerAccountId: 1 }, { name: 'provider_account_index', unique: true });
    await accounts.createIndex({ userId: 1 },                          { name: 'user_id_index' });

    await sessions.createIndex({ sessionToken: 1 }, { name: 'session_token_index', unique: true });
    await sessions.createIndex({ userId: 1 },       { name: 'user_id_index' });
    await sessions.createIndex({ expires: 1 },      { name: 'expires_index' });

    await tokens.createIndex({ identifier: 1, token: 1 }, { name: 'identifier_token_index', unique: true });
    await tokens.createIndex({ token: 1 },                { name: 'token_index', unique: true });
    await tokens.createIndex({ expires: 1 },              { name: 'expires_index' });

    await logs.createIndex({ userId: 1 },              { name: 'user_id_index' });
    await logs.createIndex({ query: 1 },               { name: 'query_index' });
    await logs.createIndex({ createdAt: -1 },          { name: 'created_at_index' });
    await logs.createIndex({ query: 1, createdAt: -1 },{ name: 'query_created_at_index' });

    console.log('✓ Standard indexes created');

    // ── Atlas Search + Vector Search indexes ──────────────────────────────────

    console.log('\nCreating Atlas Search and Vector Search indexes...');

    try {
      await recipes.createSearchIndex({
        name: 'recipe_search_index',
        definition: {
          mappings: {
            dynamic: false,
            fields: {
              title:      { type: 'string', analyzer: 'lucene.standard' },
              content:    { type: 'string', analyzer: 'lucene.standard' },
              searchText: { type: 'string', analyzer: 'lucene.standard' },
              tags:       { type: 'string', analyzer: 'lucene.keyword' },
              cuisine:    { type: 'string', analyzer: 'lucene.keyword' },
              difficulty: { type: 'string', analyzer: 'lucene.keyword' },
              category:   { type: 'string', analyzer: 'lucene.keyword' },
            },
          },
        },
      });
      console.log('✓ Atlas Search index (recipe_search_index) created');
    } catch (err: any) {
      if (err.codeName === 'IndexAlreadyExists' || err.message?.includes('already exists')) {
        console.log('  recipe_search_index already exists');
      } else {
        throw err;
      }
    }

    try {
      await recipes.createSearchIndex({
        name: 'recipe_vector_index',
        type: 'vectorSearch',
        definition: {
          fields: [{
            type: 'vector',
            path: 'embedding.vector',
            numDimensions: EMBEDDING_DIMENSIONS,
            similarity: 'cosine',
          }],
        },
      });
      console.log('✓ Vector Search index (recipe_vector_index) created');
    } catch (err: any) {
      if (err.codeName === 'IndexAlreadyExists' || err.message?.includes('already exists')) {
        console.log('  recipe_vector_index already exists');
      } else {
        throw err;
      }
    }

    console.log('\n✅ Migration complete.\n');
    console.log('Next steps:');
    console.log('  1. In Vercel → Settings → Environment Variables:');
    console.log(`     Set MONGODB_URI = <your MONGODB_URI_2 value>`);
    console.log('     Remove MONGODB_URI_2');
    console.log('  2. Redeploy the app');
    console.log('  3. Atlas Search indexes take a few minutes to build — search will work once they are READY\n');

  } finally {
    await Promise.all([oldClient.close(), newClient.close()]);
  }
}

migrate().catch(err => {
  console.error('\n❌ Migration failed:', err);
  process.exit(1);
});
