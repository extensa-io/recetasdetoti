import { anthropic } from '@/lib/anthropic';
import type { BilingualData, RecipeLanguage } from '@/server/models/recipe.model';

export const BILINGUAL_LANGUAGES = new Set<string>(['it', 'fr', 'pt']);

const LANGUAGE_NAMES: Record<string, string> = {
  it: 'Italian',
  fr: 'French',
  pt: 'Portuguese',
};

/**
 * Generate structured bilingual data from an original-language recipe text.
 * Returns null on failure so callers can degrade gracefully.
 */
export async function generateBilingualData(
  originalText: string,
  language: string
): Promise<BilingualData | null> {
  const langName = LANGUAGE_NAMES[language] ?? language;

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-5',
      max_tokens: 8000,
      messages: [
        {
          role: 'user',
          content: `You are processing a recipe written in ${langName}. Produce a bilingual data structure that pairs the original ${langName} text with English translations.

RECIPE TEXT:
${originalText}

Return ONLY a valid JSON object with this exact structure — no markdown fences, no explanations:
{
  "ingredients": [
    { "original": "<ingredient line in ${langName} with quantity>", "english": "<English translation>" }
  ],
  "steps": [
    {
      "original": "<step text in ${langName}>",
      "english": "<English translation of this step>",
      "vocab": [
        { "word": "<key culinary term or cooking verb in ${langName}>", "translation": "<English equivalent>" }
      ]
    }
  ],
  "vocabLegend": [
    { "word": "<term>", "translation": "<English>" }
  ]
}

Rules:
- ingredients: list every ingredient exactly once, preserving quantities in ${langName}
- steps: follow the recipe's preparation order
- vocab per step: identify 2–5 culinary-specific or culturally-specific terms an English speaker learning ${langName} would find educational (cooking verbs, equipment, technique names, regional terms). Skip common words unless they have a nuanced culinary meaning.
- vocabLegend: deduplicated union of all vocab terms across all steps
- Return ONLY the JSON object, nothing else`,
        },
      ],
    });

    const raw = response.content[0].type === 'text' ? response.content[0].text.trim() : '';
    if (!raw) return null;
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
    return JSON.parse(cleaned) as BilingualData;
  } catch (error) {
    console.error('generateBilingualData failed:', error);
    return null;
  }
}

/**
 * Detect recipe language from content using keyword heuristics.
 * Accurate enough for the batch-import use case.
 */
export function detectLanguageFromContent(title: string, content: string): RecipeLanguage {
  const text = `${title} ${content}`.toLowerCase();

  // Italian: cooking verbs and common culinary terms
  if (/\b(ingredienti|preparazione|cuocete|mettete|aggiungete|rosolare|sfumare|soffriggere|tegame|pentola|forno)\b/.test(text)) {
    return 'it';
  }
  // French: cooking vocabulary
  if (/\b(ingrédients|préparation|faites|mettez|ajoutez|cuire|faire revenir|poêle|casserole|four|feu doux)\b/.test(text)) {
    return 'fr';
  }
  // Portuguese: specific words that differ from Spanish
  if (/\b(ingredientes|preparo|modo de preparo|cozinhe|coloque|panela|frigideira|forno|azeite|refogue)\b/.test(text)) {
    return 'pt';
  }
  // Spanish: common indicators (after pt to avoid false matches)
  if (/\b(ingredientes|preparación|pasos|cocinar|añadir|sartén|olla|horno|sofreír|rehoguar)\b/.test(text)) {
    return 'es';
  }
  return 'en';
}
