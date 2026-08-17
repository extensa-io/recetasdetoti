import { getDb } from '../src/lib/mongodb';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL } from '../src/server/services/embedding.service';

/**
 * Creates Atlas Search and Vector Search indexes for recipes collection
 *
 * NOTE: These indexes require MongoDB Atlas (not available in local MongoDB)
 * Run this script only when connected to MongoDB Atlas
 */
async function createAtlasIndexes() {
  console.log('🔄 Creating Atlas Search and Vector Search indexes...\n');

  try {
    const db = await getDb();
    const recipesCollection = db.collection('recipes');

    // 1. Create (or update) the Atlas Search index for full-text search
    console.log('📝 Creating Atlas Search index for full-text search...');

    const searchIndexDefinition = {
      mappings: {
        dynamic: false,
        fields: {
          // `title` carries two mappings on the same path: the standard analyzer
          // for full-text matching, and an autocomplete (edgeGram) mapping that
          // powers as-you-type suggestions. Atlas accepts an array of types per
          // field, so no duplicate field is needed.
          title: [
            {
              type: 'string',
              analyzer: 'lucene.standard',
            },
            {
              type: 'autocomplete',
              tokenization: 'edgeGram',
              // 2 is the shortest prefix worth querying; 15 covers long dish
              // names without inflating the index with useless long grams.
              minGrams: 2,
              maxGrams: 15,
              // Lets "champinones" match "Champiñones" and "pate" match "Paté"
              // in the suggestion path, which matters for a bilingual corpus.
              foldDiacritics: true,
            },
          ],
          content: {
            type: 'string',
            analyzer: 'lucene.standard',
          },
          searchText: {
            type: 'string',
            analyzer: 'lucene.standard',
          },
          tags: {
            type: 'string',
            analyzer: 'lucene.keyword',
          },
          cuisine: {
            type: 'string',
            analyzer: 'lucene.keyword',
          },
          difficulty: {
            type: 'string',
            analyzer: 'lucene.keyword',
          },
          category: {
            type: 'string',
            analyzer: 'lucene.keyword',
          },
        },
      },
    };

    try {
      await recipesCollection.createSearchIndex({
        name: 'recipe_search_index',
        definition: searchIndexDefinition,
      });
      console.log('✅ Atlas Search index created successfully!');
    } catch (error: any) {
      if (error.codeName === 'IndexAlreadyExists' || error.message?.includes('already exists')) {
        // The index exists but its definition may be stale — the autocomplete
        // mapping was added after the index was first created. Update in place
        // rather than skipping, otherwise suggestions silently never work.
        console.log('ℹ️  Atlas Search index exists — updating its definition');
        await recipesCollection.updateSearchIndex('recipe_search_index', searchIndexDefinition);
        console.log('✅ Atlas Search index definition updated (rebuilds asynchronously)');
      } else {
        throw error;
      }
    }

    // 2. Create Vector Search Index for semantic search
    console.log(
      `\n📝 Creating Vector Search index for embeddings (${EMBEDDING_MODEL}, ${EMBEDDING_DIMENSIONS} dims)...`
    );

    try {
      await recipesCollection.createSearchIndex({
        name: 'recipe_vector_index',
        type: 'vectorSearch',
        definition: {
          fields: [
            {
              type: 'vector',
              path: 'embedding.vector',
              numDimensions: EMBEDDING_DIMENSIONS, // must match EMBEDDING_MODEL's output
              similarity: 'cosine',
            },
          ],
        },
      });
      console.log('✅ Vector Search index created successfully!');
    } catch (error: any) {
      if (error.codeName === 'IndexAlreadyExists' || error.message?.includes('already exists')) {
        console.log('ℹ️  Vector Search index already exists');
      } else {
        throw error;
      }
    }

    console.log('\n✅ All Atlas indexes created successfully!');
    console.log('\nℹ️  Note: It may take a few minutes for the indexes to be ready.');
    console.log('   You can check the status in MongoDB Atlas UI under Database > Search.');

    process.exit(0);
  } catch (error: any) {
    console.error('\n❌ Error creating Atlas indexes:', error);

    if (error.message?.includes('not supported') || error.codeName === 'CommandNotSupported') {
      console.log('\n⚠️  Atlas Search and Vector Search are only available on MongoDB Atlas.');
      console.log('   Make sure you are connected to an Atlas cluster, not a local MongoDB instance.');
    }

    process.exit(1);
  }
}

createAtlasIndexes();
