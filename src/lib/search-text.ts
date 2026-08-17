/**
 * Builds the `searchText` field stored on each recipe.
 *
 * This is the text indexed by Atlas Search for full-text queries. It is NOT
 * used for embeddings — those are generated from the raw content separately.
 *
 * Steps:
 *  1. Strip markdown formatting from title + content.
 *  2. Append inferred category keywords so that searches like "pasta" find
 *     recipes whose title only says "spaghetti" or "penne".
 */
export function buildSearchText(title: string, content: string): string {
  const combined = `${title}\n${content}`;

  const stripped = combined
    .replace(/#{1,6}\s+/g, '')
    .replace(/\*{1,2}(.*?)\*{1,2}/g, '$1')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .replace(/[-*+]\s+/g, '')
    .replace(/\d+\.\s+/g, '')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

  const keywords = inferKeywords(stripped);

  return keywords.length > 0 ? `${stripped} ${keywords.join(' ')}` : stripped;
}

// ── keyword inference ──────────────────────────────────────────────────────────

const PASTA_SHAPES =
  /\b(spaghetti|penne|rigatoni|linguine|fettuccine|tagliatelle|bucatini|farfalle|fusilli|orecchiette|pappardelle|lasagna|lasagne|gnocchi|ravioli|tortellini|vermicelli|capellini|conchiglie|rotini|paccheri|maccheroni|macaroni|ziti|perciatelli|mezze maniche|calamarata)\b/i;

const SEAFOOD_SPECIES =
  /\b(salmon|tuna|cod|halibut|sea bass|branzino|trout|sardines?|anchovies|anchovy|mackerel|tilapia|sole|flounder|mahi|snapper|grouper|shrimp|prawns?|scallops?|clams?|mussels?|oysters?|squid|octopus|crab|lobster)\b/i;

const POULTRY =
  /\b(chicken|turkey|duck|cornish hen|quail|pheasant)\b/i;

const RED_MEAT =
  /\b(beef|steak|veal|lamb|pork|venison|bison|prosciutto|pancetta|guanciale|chorizo|sausage)\b/i;

const RICE_DISHES =
  /\b(risotto|arroz|pilaf|paella|biryani|fried rice)\b/i;

/**
 * Coarse dish-type keywords inferred from recipe text. Shared with the embedding
 * card builder (`buildEmbeddingText`) so lexical and semantic retrieval agree on
 * how a recipe is categorised.
 */
export function inferKeywords(text: string): string[] {
  const keywords: string[] = [];

  if (PASTA_SHAPES.test(text)) keywords.push('pasta');
  if (SEAFOOD_SPECIES.test(text)) keywords.push('fish seafood');
  if (POULTRY.test(text)) keywords.push('poultry');
  if (RED_MEAT.test(text)) keywords.push('meat');
  if (RICE_DISHES.test(text)) keywords.push('rice');

  return keywords;
}
