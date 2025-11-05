import { VoyageAIClient } from 'voyageai';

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
  private model = 'voyage-large-2'; // General-purpose embedding model for text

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
        inputType
      });

      if (!response.data || response.data.length === 0) {
        throw new Error('No embedding data returned from API');
      }

      const embedding = response.data[0]?.embedding;
      if (!embedding) {
        throw new Error('No embedding found in response data');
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
        inputType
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
   * Generate embedding specifically for recipe content
   */
  async generateRecipeEmbedding(recipeContent: string): Promise<EmbeddingResult> {
    // Clean and prepare recipe content for embedding
    const cleanContent = this.prepareRecipeContent(recipeContent);
    return this.generateEmbedding(cleanContent, 'document');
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