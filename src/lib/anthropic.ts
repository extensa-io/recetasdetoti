import Anthropic from '@anthropic-ai/sdk';
import { claudeRequest, messageText } from '@/lib/claude-model';

if (!process.env.ANTHROPIC_API_KEY) {
  throw new Error('ANTHROPIC_API_KEY environment variable is required');
}

export const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

export async function generateRecipeResponse(prompt: string, context?: string): Promise<string> {
  const systemMessage = `You are a helpful cooking assistant for "Las Recetas de Toti". 
  You have extensive knowledge about recipes, cooking techniques, and ingredients.
  ${context ? `Here's some relevant recipe context: ${context}` : ''}
  
  Provide helpful, accurate cooking advice in Spanish or English based on the user's language.`;

  const message = await anthropic.messages.create({
    ...claudeRequest('medium'),
    max_tokens: 1500,
    system: systemMessage,
    messages: [
      {
        role: 'user',
        content: prompt,
      },
    ],
  });

  return messageText(message) || 'Sorry, I could not generate a response.';
}