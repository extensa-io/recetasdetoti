import { anthropic } from '@/lib/anthropic';
import { extractIngredientLines } from '@/lib/recipe-sections';

/**
 * A single line item on the consolidated shopping list.
 * `amount` may be empty (e.g. "salt to taste" → amount: "", item: "salt to taste").
 */
export interface ConsolidatedIngredient {
  amount: string;
  item: string;
}

// `extractIngredientLines` lives in recipe-sections.ts (dependency-free) so the
// embedding pipeline can parse ingredients without importing this module, which
// constructs the Anthropic client at import time.
export { extractIngredientLines };

export interface RecipeIngredients {
  title: string;
  ingredients: string[];
}

const SYSTEM_PROMPT = `You are a kitchen assistant that merges the ingredient lists of several recipes into ONE consolidated shopping list.

Rules:
- Combine identical or clearly equivalent ingredients into a single entry (e.g. "onion" and "onions", "diced tomato" and "tomatoes").
- Sum the quantities when the units match or are convertible: 1 onion + 3 onions = 4 onions; 200 g + 300 g = 500 g; 1 cup + 1 cup = 2 cups.
- When the same ingredient appears with incompatible units (e.g. "2 cups flour" and "500 g flour"), keep ONE entry and join the amounts with " + " (e.g. "2 cups + 500 g").
- For ingredients without a real quantity (e.g. "salt to taste", "olive oil"), put any qualifier in "amount" (or leave it empty) and the name in "item".
- Keep ingredient names in the SAME language as the input. Do NOT translate.
- Order the list the way a shopper would like it: group similar items (produce, dairy, pantry, etc.) together, but do NOT output category labels.
- Return ONLY a JSON array, no prose, no markdown fences. Each element is an object: {"amount": string, "item": string}. "amount" may be an empty string.`;

/**
 * Ask Claude to merge ingredients across recipes into a consolidated list,
 * summing compatible quantities. Returns `[]` when there is nothing to merge.
 */
export async function consolidateIngredients(
  recipes: RecipeIngredients[]
): Promise<ConsolidatedIngredient[]> {
  const usable = recipes.filter((r) => r.ingredients.length > 0);
  if (usable.length === 0) return [];

  const body = usable
    .map(
      (r) =>
        `Recipe: ${r.title}\n${r.ingredients.map((i) => `- ${i}`).join('\n')}`
    )
    .join('\n\n');

  const message = await anthropic.messages.create({
    model: 'claude-sonnet-4-5',
    max_tokens: 2000,
    temperature: 0,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: `Consolidate the ingredients from these ${usable.length} recipe(s) into one shopping list:\n\n${body}`,
      },
    ],
  });

  const text =
    message.content.length > 0 && message.content[0].type === 'text'
      ? message.content[0].text
      : '';

  return parseConsolidated(text);
}

/** Best-effort JSON parse: tolerate code fences and surrounding prose. */
function parseConsolidated(text: string): ConsolidatedIngredient[] {
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start === -1 || end === -1 || end < start) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const result: ConsolidatedIngredient[] = [];
  for (const entry of parsed) {
    if (entry && typeof entry === 'object') {
      const amount = (entry as Record<string, unknown>).amount;
      const item = (entry as Record<string, unknown>).item;
      if (typeof item === 'string' && item.trim()) {
        result.push({
          amount: typeof amount === 'string' ? amount.trim() : '',
          item: item.trim(),
        });
      }
    }
  }
  return result;
}
