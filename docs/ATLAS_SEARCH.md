# MongoDB Atlas Search & Vector Search

This document explains how to set up and use Atlas Search (full-text search) and Vector Search (semantic search) features for the recipe collection.

## Prerequisites

⚠️ **Important**: Atlas Search and Vector Search are MongoDB Atlas-exclusive features. They will **NOT work** with local MongoDB instances.

- MongoDB Atlas cluster (M0 free tier or higher)
- Database connected to Atlas (not local MongoDB)
- Recipes with embeddings generated (run `npm run import-recipes`)

## Setup Instructions

### 1. Create Atlas Indexes

Run the script to create both search indexes:

```bash
tsx --env-file=.env scripts/create-atlas-indexes.ts
```

This will create:
- **recipe_search_index**: Full-text search index
- **recipe_vector_index**: Vector search index for embeddings

### 2. Verify Index Creation

1. Go to [MongoDB Atlas](https://cloud.mongodb.com/)
2. Navigate to your cluster
3. Click **"Database"** → **"Search"**
4. You should see both indexes listed with status "Active"

⏱️ **Note**: It may take 1-5 minutes for indexes to build, especially for large collections.

## Index Specifications

### Full-Text Search Index (recipe_search_index)

```json
{
  "name": "recipe_search_index",
  "mappings": {
    "dynamic": false,
    "fields": {
      "title": {
        "type": "string",
        "analyzer": "lucene.standard"
      },
      "content": {
        "type": "string",
        "analyzer": "lucene.standard"
      },
      "searchText": {
        "type": "string",
        "analyzer": "lucene.standard"
      },
      "tags": {
        "type": "string",
        "analyzer": "lucene.keyword"
      },
      "cuisine": {
        "type": "string",
        "analyzer": "lucene.keyword"
      },
      "difficulty": {
        "type": "string",
        "analyzer": "lucene.keyword"
      },
      "category": {
        "type": "string",
        "analyzer": "lucene.keyword"
      }
    }
  }
}
```

### Vector Search Index (recipe_vector_index)

```json
{
  "name": "recipe_vector_index",
  "type": "vectorSearch",
  "fields": [
    {
      "type": "vector",
      "path": "embedding.vector",
      "numDimensions": 1024,
      "similarity": "cosine"
    }
  ]
}
```

## Usage Examples

### Full-Text Search

```typescript
import { searchRecipesFullText } from '@/server/models/recipe.model';

// Basic search
const results = await searchRecipesFullText('chicken pasta');

// With filters
const filtered = await searchRecipesFullText('chicken', {
  cuisine: 'italian',
  difficulty: 'easy',
  tags: ['main course', 'pasta'],
  limit: 20,
  skip: 0,
});
```

### Vector Search (Semantic Search)

```typescript
import { searchRecipesVector } from '@/server/models/recipe.model';
import { EmbeddingService } from '@/server/services/embedding.service';

// Generate query embedding. Queries use generateQueryEmbedding (inputType:
// 'query'); generateRecipeEmbedding is for indexing recipes and takes the
// recipe's structured fields, not a string.
const embeddingService = new EmbeddingService();
const result = await embeddingService.generateQueryEmbedding(
  'I want something spicy and vegetarian'
);

// Search by semantic similarity
const similar = await searchRecipesVector(result.embedding, {
  limit: 10,
  cuisine: 'mexican',
});
```

## Features

### Atlas Search Features

- **Fuzzy matching**: Handles typos (max 1 edit distance)
- **Multi-field search**: Searches across title, content, and searchText
- **Filters**: Cuisine, difficulty, tags
- **Relevance scoring**: Results sorted by relevance
- **Pagination**: Skip and limit support

### Vector Search Features

- **Semantic search**: Finds recipes by meaning, not just keywords
- **Cosine similarity**: Uses cosine distance for similarity
- **Pre-filtering**: Filter by cuisine/difficulty before vector search
- **Relevance scoring**: Results sorted by similarity score

## Search Comparison

| Feature | Text Search (Built-in) | Atlas Search | Vector Search |
|---------|----------------------|--------------|---------------|
| Exact matches | ✅ | ✅ | ❌ |
| Fuzzy matching | ❌ | ✅ | ❌ |
| Typo tolerance | ❌ | ✅ | ❌ |
| Semantic understanding | ❌ | ❌ | ✅ |
| "Similar recipes" | ❌ | ❌ | ✅ |
| Works locally | ✅ | ❌ | ❌ |
| Requires Atlas | ❌ | ✅ | ✅ |
| Requires embeddings | ❌ | ❌ | ✅ |

## Troubleshooting

### Error: "CommandNotSupported" or "not supported"

**Cause**: You're connected to a local MongoDB instance, not Atlas.

**Solution**: Update your `MONGODB_URI` in `.env` to point to your MongoDB Atlas cluster.

### Error: "Index not found"

**Cause**: The search index hasn't been created or isn't ready yet.

**Solution**:
1. Run `tsx --env-file=.env scripts/create-atlas-indexes.ts`
2. Wait 1-5 minutes for indexes to build
3. Check index status in Atlas UI

### No results from vector search

**Cause**: Recipes don't have embeddings generated.

**Solution**: Run `npm run import-recipes` to generate embeddings for all recipes.

### Search returns low-quality results

**For Atlas Search**:
- Try adjusting the `fuzzy.maxEdits` parameter (0, 1, or 2)
- Add more specific filters (cuisine, tags)

**For Vector Search**:
- Increase `numCandidates` (default: limit * 10)
- Use more detailed query text for embedding generation
- Ensure embeddings are using the same model (voyage-4-large, 1024 dimensions)

## Performance Considerations

### Atlas Search
- **Fast**: Usually < 100ms for most queries
- **Scales well**: Performance maintained with large collections
- **Cost**: No additional cost on M0 tier

### Vector Search
- **Moderate**: Usually 100-300ms depending on collection size
- **Memory intensive**: Requires more resources than text search
- **Cost**: May require M10+ tier for large collections

## API Endpoints

To use these search features in your app, create API endpoints:

```typescript
// src/app/api/search/fulltext/route.ts
import { searchRecipesFullText } from '@/server/models/recipe.model';

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const query = searchParams.get('q') || '';

  const results = await searchRecipesFullText(query);
  return NextResponse.json({ success: true, data: results });
}
```

```typescript
// src/app/api/search/semantic/route.ts
import { searchRecipesVector } from '@/server/models/recipe.model';
import { EmbeddingService } from '@/server/services/embedding.service';

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const query = searchParams.get('q') || '';

  const embeddingService = new EmbeddingService();
  const { embedding } = await embeddingService.generateQueryEmbedding(query);

  const results = await searchRecipesVector(embedding);
  return NextResponse.json({ success: true, data: results });
}
```

## Next Steps

1. ✅ Create Atlas indexes
2. ✅ Generate embeddings for recipes
3. 🔲 Implement search API endpoints
4. 🔲 Add search UI in the frontend
5. 🔲 Implement hybrid search (combine Atlas + Vector)
