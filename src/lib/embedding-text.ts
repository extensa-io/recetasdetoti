/**
 * Builds the text that gets embedded for a recipe.
 *
 * This is deliberately NOT the recipe's markdown. Embedding whole recipes made
 * every vector look alike: instructional boilerplate ("preheat the oven",
 * "season to taste", "simmer for 20 minutes") is near-identical across the
 * corpus, so it dominated the vector and pulled all recipes toward a common
 * centroid. On a corpus of a few hundred recipes that leaves ANN ranking close
 * to arbitrary, which is how a query for "pargo" ended up returning lentejas.
 *
 * Instead we build a compact "recipe card" of the fields that actually
 * discriminate between recipes: what the dish is called, what cuisine it
 * belongs to, and what goes into it. Preparation method is dropped entirely.
 *
 * Original-language names are included alongside the English ones. voyage-4 is
 * multilingual and places translations near each other, but only if the foreign
 * term is present in the indexed text at all — that is what lets a Spanish
 * query term reach an English-titled recipe.
 *
 * Keep this in sync with `buildSearchText` (lexical side) conceptually: both
 * describe the same recipe, one for Atlas Search and one for vector search.
 */

import { extractIngredientLines } from '@/lib/recipe-sections';
import { inferKeywords } from '@/lib/search-text';

export interface EmbeddingTextInput {
  title: string;
  content: string;
  cuisine?: string | null;
  difficulty?: string | null;
  servings?: string | null;
  prepTime?: string | null;
  cookTime?: string | null;
  /** Original-language markdown, for non-English recipes. */
  originalContent?: string | null;
  /** Bilingual pairs, when the AI pipeline produced them (it/fr/pt). */
  bilingualData?: {
    ingredients?: { original: string; english: string }[];
  } | null;
}

/** Ingredients past this count are noise for retrieval (garnishes, seasonings). */
const MAX_INGREDIENTS = 25;
/** Safety cap. A well-formed card is 100–200 tokens; this is far above that. */
const MAX_CARD_CHARS = 4000;

/**
 * Leading quantity: digits, unicode fractions, ranges, and separators.
 * "2 1/2 cups flour" → "cups flour"; "¼ tsp salt" → "tsp salt".
 */
const LEADING_QUANTITY = /^[\d¼-¾⅐-⅞\s./,+×x-]+/;

const UNITS = [
  'cups?', 'c', 'tbsps?', 'tablespoons?', 'tsps?', 'teaspoons?',
  'grams?', 'g', 'kilograms?', 'kg', 'milliliters?', 'ml', 'liters?', 'litres?', 'l',
  'ounces?', 'oz', 'pounds?', 'lbs?', 'lb',
  'cloves?', 'cans?', 'jars?', 'packages?', 'pkgs?', 'bunches', 'bunch',
  'sprigs?', 'slices?', 'pieces?', 'pinch(?:es)?', 'dashes', 'dash',
  'quarts?', 'pints?', 'sticks?', 'heads?', 'stalks?', 'fillets?',
];

/** A unit word (optionally "of") at the start of what's left after the quantity. */
const LEADING_UNIT = new RegExp(`^(?:${UNITS.join('|')})\\b\\.?\\s*(?:of\\s+)?`, 'i');

/** Joins the two halves of a quantity range: "1 ¼ to 1 ½ pounds pasta". */
const LEADING_RANGE_CONNECTOR = /^(?:to|or)\s+/i;

/** Size/state adjectives that carry no retrieval signal on their own. */
const LEADING_QUALIFIER =
  /^(?:whole|large|medium|small|extra[-\s]large|fresh|freshly|dried|ground|finely|coarsely|roughly|thinly|ripe|raw|cooked|frozen|canned|boneless|skinless)\s+/i;

/**
 * Reduce an ingredient line to the food it names.
 *
 * "2 whole red snappers (about 1 lb each), cleaned" → "red snappers"
 */
export function normalizeIngredient(line: string): string {
  let out = line.toLowerCase();

  // Drop parentheticals and everything after the first comma — those hold
  // preparation notes ("finely chopped") rather than the ingredient itself.
  out = out.replace(/\([^)]*\)/g, ' ');
  out = out.split(',')[0];
  // "flour, for dusting" is already handled above; this catches "oil for frying".
  out = out.split(/\s+for\s+/)[0];
  out = out.replace(/\s+/g, ' ').trim();

  // Strip quantity / range connector / unit repeatedly. Amounts nest in several
  // shapes: "2 cans of 400g tomatoes", "1 ¼ to 1 ½ pounds pasta" (a range, where
  // the connector sits between two quantities), "3 tablespoons butter".
  let before: string;
  do {
    before = out;
    out = out.replace(LEADING_QUANTITY, '');
    out = out.replace(LEADING_RANGE_CONNECTOR, '');
    out = out.replace(LEADING_UNIT, '');
  } while (out !== before && out.length > 0);

  // Strip qualifiers repeatedly ("fresh finely ground pepper" → "pepper"), but
  // never down to nothing — "ground beef" must not become "beef" if that empties
  // the string, and "whole" alone should be kept rather than dropped.
  let previous: string;
  do {
    previous = out;
    const stripped = out.replace(LEADING_QUALIFIER, '');
    if (stripped.trim().length > 0) out = stripped;
  } while (out !== previous);

  return out.replace(/[.;:]+$/, '').trim();
}

/** First markdown heading or first non-empty line, used as a recipe's own name. */
function extractOriginalTitle(originalContent: string): string | null {
  for (const raw of originalContent.split('\n')) {
    const trimmed = raw.trim();
    if (trimmed === '') continue;
    const heading = trimmed.match(/^#{1,6}\s+(.+)/);
    return (heading ? heading[1] : trimmed).trim() || null;
  }
  return null;
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const key = value.toLowerCase();
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

/**
 * Build the recipe card to embed. Deterministic and side-effect free so it can
 * be unit tested and re-run over the whole collection by
 * `scripts/reembed-recipes.ts`.
 */
export function buildEmbeddingText(input: EmbeddingTextInput): string {
  const {
    title,
    content,
    cuisine,
    difficulty,
    servings,
    prepTime,
    cookTime,
    originalContent,
    bilingualData,
  } = input;

  const lines: string[] = [];

  lines.push(title.trim());

  const originalTitle = originalContent ? extractOriginalTitle(originalContent) : null;
  if (originalTitle && originalTitle.toLowerCase() !== title.trim().toLowerCase()) {
    lines.push(`Also known as: ${originalTitle}`);
  }

  if (cuisine) lines.push(`Cuisine: ${cuisine}`);

  const dishTypes = inferKeywords(`${title} ${content}`);
  if (dishTypes.length > 0) lines.push(`Dish type: ${dishTypes.join(', ')}`);

  const facts = [
    servings && `serves ${servings}`,
    prepTime && `prep ${prepTime}`,
    cookTime && `cook ${cookTime}`,
    difficulty && `${difficulty} difficulty`,
  ].filter(Boolean);
  if (facts.length > 0) lines.push(facts.join(' | '));

  const englishIngredients = dedupe(
    extractIngredientLines(content).map(normalizeIngredient)
  ).slice(0, MAX_INGREDIENTS);
  if (englishIngredients.length > 0) {
    lines.push(`Ingredients: ${englishIngredients.join(', ')}`);
  }

  // Original-language ingredient names, so a foreign query term has something
  // to land on. Prefer the curated bilingual pairs; fall back to parsing the
  // original markdown for languages the bilingual pipeline does not cover (es).
  const originalIngredients = dedupe(
    (bilingualData?.ingredients?.length
      ? bilingualData.ingredients.map((pair) => pair.original)
      : originalContent
        ? extractIngredientLines(originalContent)
        : []
    ).map(normalizeIngredient)
  ).slice(0, MAX_INGREDIENTS);

  if (originalIngredients.length > 0) {
    lines.push(`Ingredients (original language): ${originalIngredients.join(', ')}`);
  }

  return lines.join('\n').slice(0, MAX_CARD_CHARS);
}
