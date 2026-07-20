import { getDb } from '../src/lib/mongodb';

async function ensureAllIndexes() {
  console.log('🔄 Ensuring all database indexes...\n');

  try {
    const db = await getDb();

    // 1. Recipes Collection Indexes
    console.log('📝 Creating recipe indexes...');
    const recipesCollection = db.collection('recipes');

    await recipesCollection.createIndex(
      { slug: 1 },
      { name: 'slug_index', unique: true }
    );

    await recipesCollection.createIndex(
      { title: 'text', content: 'text', searchText: 'text' },
      { name: 'text_search_index' }
    );

    await recipesCollection.createIndex(
      { cuisine: 1, difficulty: 1 },
      { name: 'cuisine_difficulty_index' }
    );

    await recipesCollection.createIndex(
      { tags: 1 },
      { name: 'tags_index' }
    );

    await recipesCollection.createIndex(
      { createdAt: -1 },
      { name: 'created_at_index' }
    );

    await recipesCollection.createIndex(
      { rating: -1 },
      { name: 'rating_index' }
    );
    console.log('✅ Recipe indexes created');

    // 2. User Recipe Progress Collection Indexes
    console.log('\n📝 Creating user recipe progress indexes...');
    const progressCollection = db.collection('user_recipe_progress');

    await progressCollection.createIndex(
      { userId: 1, recipeId: 1 },
      { name: 'user_recipe_index', unique: true }
    );

    await progressCollection.createIndex(
      { userId: 1 },
      { name: 'user_id_index' }
    );
    console.log('✅ User recipe progress indexes created');

    // 2b. Cooking Session Collection Indexes
    console.log('\n📝 Creating cooking session indexes...');
    const cookingSessionCollection = db.collection('cooking_sessions');

    await cookingSessionCollection.createIndex(
      { userId: 1, recipeId: 1 },
      { name: 'user_recipe_index', unique: true }
    );

    await cookingSessionCollection.createIndex(
      { userId: 1, startedAt: -1 },
      { name: 'user_started_at_index' }
    );
    console.log('✅ Cooking session indexes created');

    // 2c. Cooking History Collection Indexes
    console.log('\n📝 Creating cooking history indexes...');
    const cookingHistoryCollection = db.collection('cooking_history');

    await cookingHistoryCollection.createIndex(
      { userId: 1, recipeId: 1, cookedAt: -1 },
      { name: 'user_recipe_cooked_at_index' }
    );
    console.log('✅ Cooking history indexes created');

    // 3. Users Collection Indexes
    console.log('\n📝 Creating user indexes...');
    const usersCollection = db.collection('users');

    await usersCollection.createIndex(
      { email: 1 },
      { name: 'email_index', unique: true }
    );

    await usersCollection.createIndex(
      { 'authorization.isApproved': 1 },
      { name: 'authorization_approved_index' }
    );
    console.log('✅ User indexes created');

    // 4. Accounts Collection Indexes (NextAuth)
    console.log('\n📝 Creating account indexes...');
    const accountsCollection = db.collection('accounts');

    await accountsCollection.createIndex(
      { provider: 1, providerAccountId: 1 },
      { name: 'provider_account_index', unique: true }
    );

    await accountsCollection.createIndex(
      { userId: 1 },
      { name: 'user_id_index' }
    );
    console.log('✅ Account indexes created');

    // 5. Sessions Collection Indexes (NextAuth)
    console.log('\n📝 Creating session indexes...');
    const sessionsCollection = db.collection('sessions');

    await sessionsCollection.createIndex(
      { sessionToken: 1 },
      { name: 'session_token_index', unique: true }
    );

    await sessionsCollection.createIndex(
      { userId: 1 },
      { name: 'user_id_index' }
    );

    await sessionsCollection.createIndex(
      { expires: 1 },
      { name: 'expires_index' }
    );
    console.log('✅ Session indexes created');

    // 6. Verification Tokens Collection Indexes (NextAuth)
    console.log('\n📝 Creating verification token indexes...');
    const tokensCollection = db.collection('verification_tokens');

    await tokensCollection.createIndex(
      { identifier: 1, token: 1 },
      { name: 'identifier_token_index', unique: true }
    );

    await tokensCollection.createIndex(
      { token: 1 },
      { name: 'token_index', unique: true }
    );

    await tokensCollection.createIndex(
      { expires: 1 },
      { name: 'expires_index' }
    );
    console.log('✅ Verification token indexes created');

    // 7. Search Logs Collection Indexes
    console.log('\n📝 Creating search log indexes...');
    const searchLogsCollection = db.collection('searchlogs');

    await searchLogsCollection.createIndex(
      { userId: 1 },
      { name: 'user_id_index' }
    );

    await searchLogsCollection.createIndex(
      { query: 1 },
      { name: 'query_index' }
    );

    await searchLogsCollection.createIndex(
      { createdAt: -1 },
      { name: 'created_at_index' }
    );

    await searchLogsCollection.createIndex(
      { query: 1, createdAt: -1 },
      { name: 'query_created_at_index' }
    );
    console.log('✅ Search log indexes created');

    console.log('\n✅ All indexes created successfully!');
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Error creating indexes:', error);
    process.exit(1);
  }
}

ensureAllIndexes();
