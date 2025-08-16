import Anthropic from '@anthropic-ai/sdk';

if (!process.env.ANTHROPIC_API_KEY) {
  throw new Error('ANTHROPIC_API_KEY environment variable is required');
}

export const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

export async function generateEmbedding(text: string): Promise<number[]> {
  // Note: Anthropic doesn't provide embeddings directly
  // You might need to use a different service for embeddings
  // or implement a simple text similarity approach
  throw new Error('Embedding service not implemented');
}

export async function generateRecipeResponse(prompt: string, context?: string): Promise<string> {
  const systemMessage = `You are a helpful cooking assistant for "Las Recetas de Toti". 
  You have extensive knowledge about recipes, cooking techniques, and ingredients.
  ${context ? `Here's some relevant recipe context: ${context}` : ''}
  
  Provide helpful, accurate cooking advice in Spanish or English based on the user's language.`;

  const message = await anthropic.messages.create({
    model: 'claude-3-5-sonnet-20241022',
    max_tokens: 1000,
    temperature: 0.7,
    system: systemMessage,
    messages: [
      {
        role: 'user',
        content: prompt,
      },
    ],
  });

  return message.content[0].type === 'text' 
    ? message.content[0].text 
    : 'Sorry, I could not generate a response.';
}