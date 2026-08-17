import { VoyageAIClient } from 'voyageai';
import { buildEmbeddingText, type EmbeddingTextInput } from '@/lib/embedding-text';

/**
 * Embedding model and output dimension.
 *
 * `voyage-4-large` is Voyage's best general-purpose multilingual retrieval model
 * (32k context; output dimensions 256/512/1024/2048 via Matryoshka learning).
 * It replaces `voyage-large-2`, which was English-centric — foreign-language
 * query terms landed near the centre of the embedding space and returned
 * effectively random neighbours.
 *
 * 1024 is Voyage's default dimension and is smaller than the 1536 previously
 * used, so the vector index gets cheaper as well as better.
 *
 * EMBEDDING_DIMENSIONS must match `numDimensions` on the `recipe_vector_index`
 * Atlas Vector Search index. Changing either requires re-embedding the whole
 * collection and rebuilding that index — see scripts/reembed-recipes.ts.
 */
export const EMBEDDING_MODEL = 'voyage-4-large';
export const EMBEDDING_DIMENSIONS = 1024;

export interface EmbeddingResult {
  embedding: number[];
  tokens: number;
}

export interface BatchEmbeddingResult {
  embeddings: number[][];
  totalTokens: number;
}

export class EmbeddingService {
  private client: VoyageAIClient;
  private model = EMBEDDING_MODEL;

  constructor() {
    this.client = new VoyageAIClient({
      apiKey: process.env.VOYAGE_API_KEY
    });
  }

  /**
   * Get the current embedding model being used
   */
  getModel(): string {
    return this.model;
  }

  /**
   * Generate embeddings for a single text (document or query)
   */
  async generateEmbedding(
    text: string,
    inputType: 'query' | 'document' = 'document'
  ): Promise<EmbeddingResult> {
    try {
      const response = await this.client.embed({
        input: text,
        model: this.model,
        inputType,
        outputDimension: EMBEDDING_DIMENSIONS
      });

      if (!response.data || response.data.length === 0) {
        throw new Error('No embedding data returned from API');
      }

      const embedding = response.data[0]?.embedding;
      if (!embedding) {
        throw new Error('No embedding found in response data');
      }

      // A dimension mismatch would be silently accepted by $vectorSearch on
      // insert and only surface later as missing search results.
      if (embedding.length !== EMBEDDING_DIMENSIONS) {
        throw new Error(
          `Expected ${EMBEDDING_DIMENSIONS}-dimension embedding from ${this.model}, got ${embedding.length}`
        );
      }

      return {
        embedding,
        tokens: response.usage?.totalTokens ?? 0
      };
    } catch (error) {
      console.error('Error generating embedding:', error);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to generate embedding: ${message}`);
    }
  }

  /**
   * Generate embeddings for multiple texts in batch
   */
  async generateBatchEmbeddings(
    texts: string[],
    inputType: 'query' | 'document' = 'document'
  ): Promise<BatchEmbeddingResult> {
    try {
      // Voyage API has limits: max 128 texts, max 320K tokens total
      if (texts.length > 128) {
        throw new Error('Batch size cannot exceed 128 texts');
      }

      const response = await this.client.embed({
        input: texts,
        model: this.model,
        inputType,
        outputDimension: EMBEDDING_DIMENSIONS
      });

      if (!response.data || response.data.length === 0) {
        throw new Error('No embedding data returned from API');
      }

      const embeddings: number[][] = [];
      for (const item of response.data) {
        if (!item.embedding) {
          throw new Error('Missing embedding in response data item');
        }
        embeddings.push(item.embedding);
      }

      return {
        embeddings,
        totalTokens: response.usage?.totalTokens ?? 0
      };
    } catch (error) {
      console.error('Error generating batch embeddings:', error);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to generate batch embeddings: ${message}`);
    }
  }

  /**
   * Generate the embedding for a recipe.
   *
   * Takes the recipe's structured fields rather than its markdown: the vector is
   * built from a compact "recipe card" (title, cuisine, dish type, ingredients
   * in both languages) instead of the full text. See `buildEmbeddingText` for
   * why. All call sites go through here so the card cannot drift between the
   * create route, the update route, and the bulk importer.
   */
  async generateRecipeEmbedding(recipe: EmbeddingTextInput): Promise<EmbeddingResult> {
    const card = this.prepareRecipeContent(buildEmbeddingText(recipe));
    return this.generateEmbedding(card, 'document');
  }

  /**
   * Generate embedding for search queries
   */
  async generateQueryEmbedding(query: string): Promise<EmbeddingResult> {
    return this.generateEmbedding(query.trim(), 'query');
  }

  /**
   * Prepare recipe content for embedding generation
   */
  private prepareRecipeContent(content: string): string {
    // Remove excessive whitespace and normalize
    return content
      .replace(/\n\s*\n/g, '\n') // Remove multiple empty lines
      .replace(/\s+/g, ' ') // Normalize spaces
      .trim()
      .substring(0, 32000); // Ensure within token limits
  }
}