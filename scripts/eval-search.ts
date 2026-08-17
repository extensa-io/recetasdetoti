#!/usr/bin/env tsx

/**
 * Relevance evaluation for hybrid search.
 *
 * Search quality cannot be tuned by feel: every change to the embedding card,
 * the fusion weights, the reranker or STRONG_MATCH_THRESHOLD needs a
 * before/after number. This runs a labelled query set and reports the metrics.
 *
 *   tsx --env-file=.env scripts/eval-search.ts              # current pipeline
 *   tsx --env-file=.env scripts/eval-search.ts --baseline   # without $rerank
 *   tsx --env-file=.env scripts/eval-search.ts --verbose    # per-query results
 *
 * Metrics:
 *   Recall@5/@10  fraction of expected recipes found in the top k
 *   MRR           mean reciprocal rank of the first expected recipe
 *   NDCG@10       rank-discounted gain, so being right at #1 beats #8
 *   False-strong  results presented as confident matches that are not expected.
 *                 This is the metric for the original bug: a query for "pargo"
 *                 returning Lentejas as an authoritative hit.
 *   Missed-strong expected recipes that were found but demoted to "weak",
 *                 i.e. the threshold is set too high.
 */

import { searchRecipesHybrid, STRONG_MATCH_THRESHOLD } from '../src/server/models/recipe.model';
import { EmbeddingService } from '../src/server/services/embedding.service';

interface EvalCase {
  query: string;
  /** Slugs that should rank highly. Order does not matter. */
  expected: string[];
  /** Slugs that must never appear as a strong match. */
  forbidden?: string[];
  note?: string;
}

/**
 * Labelled query set. `expected: []` means the collection genuinely has no good
 * answer, so the correct behaviour is to return no strong matches at all.
 */
const CASES: EvalCase[] = [
  // ── cross-lingual: the original failure ──────────────────────────────────
  {
    query: 'pargo',
    expected: ['puerto_rican_fried_red_snapper_chillo_frito_with_avocado_and_pineapple_mojo'],
    forbidden: ['lentejas', 'gremopesto_bestial'],
    note: 'the reported bug',
  },
  {
    query: 'red snapper',
    expected: ['puerto_rican_fried_red_snapper_chillo_frito_with_avocado_and_pineapple_mojo'],
  },
  { query: 'camarones', expected: ['ceviche_de_camaron_colombiano', 'cazuela_de_mariscos'] },
  { query: 'shrimp', expected: ['ceviche_de_camaron_colombiano', 'cazuela_de_mariscos'] },
  { query: 'lentils', expected: ['greek_lentil_soup_fakes', 'lentejas'] },
  { query: 'lentejas', expected: ['lentejas', 'greek_lentil_soup_fakes'] },
  { query: 'cordero', expected: ['chilindron_de_cordero', 'greek_lamb_roast', 'slow-roasted_boneless_leg_of_lamb', 'agnello_al_forno_con_patate'] },
  { query: 'pulpo', expected: ['tiradito_de_pulpo_a_la_vinagreta'] },
  { query: 'octopus', expected: ['tiradito_de_pulpo_a_la_vinagreta'] },
  { query: 'garbanzo beans', expected: ['garbanzos', 'hummus'] },

  // ── exact and near-exact titles ──────────────────────────────────────────
  { query: 'carbonara', expected: ['spaghetti_carbonara'] },
  { query: 'puttanesca', expected: ['spaghetti_alla_puttanesca'] },
  { query: 'shakshuka', expected: ['shakshuka'] },
  { query: 'tabouleh', expected: ['tabouleh'] },
  { query: 'risotto alla milanese', expected: ['risotto_alla_milanese', 'saffron_risotto'] },
  { query: 'bolognese', expected: ['bolognese_sauce', 'friggione_bolognese'] },

  // ── typos, which the fuzzy text clause should absorb ─────────────────────
  { query: 'carbonarra', expected: ['spaghetti_carbonara'], note: 'typo' },
  { query: 'shakshouka', expected: ['shakshuka'], note: 'alternate spelling' },
  { query: 'focacia', expected: ['focaccia'], note: 'typo' },

  // ── dish type and category ───────────────────────────────────────────────
  { query: 'pizza', expected: ['pizza', 'pizza_rossa', 'pizza_sauce', 'pizza_al_formaggio'] },
  { query: 'bread', expected: ['naan_bread', 'chourico_bread', 'banana_bread', 'french_style_country_bread_miche', 'focaccia'] },
  { query: 'risotto', expected: ['risotto_alla_milanese', 'saffron_risotto'] },
  { query: 'soup', expected: ['cauliflower_soup', 'colcannon_soup', 'greek_lentil_soup_fakes', 'provencal_greens_soup', 'bok_choy_ginger_shiitake_soup', '5-ingredient_creamy_white_bean_and_garlic_soup'] },
  { query: 'lamb', expected: ['greek_lamb_roast', 'slow-roasted_boneless_leg_of_lamb', 'chilindron_de_cordero', 'agnello_al_forno_con_patate', 'lebanese_kibbe'] },
  { query: 'chicken', expected: ['roast_chicken', 'butter_chicken_recipe', 'chicken_parm', 'chicken_tinga', 'chicken_salad', 'jamie_olivers_chicken_in_milk', 'arroz_verde_con_pollo', 'persian_chicken_with_chelow', 'chicken_curry_recipe', 'colombian_chicken_stew'] },

  // ── ingredient-led queries ───────────────────────────────────────────────
  { query: 'salmon', expected: ['salmon_lox', 'pate_de_salmon'] },
  { query: 'mussels', expected: ['mussels_steamed_in_guinness'] },
  { query: 'cauliflower', expected: ['cauliflower_soup', 'roasted_cauliflower'] },
  { query: 'chickpeas', expected: ['garbanzos', 'hummus'] },

  // ── nothing in the collection answers these ──────────────────────────────
  { query: 'chocolate cake', expected: [], note: 'no chocolate cake exists' },
  { query: 'sushi', expected: [], note: 'no sushi exists' },
  { query: 'pad thai', expected: [], note: 'no thai noodles exist' },
];

const baseline = process.argv.includes('--baseline');
const verbose = process.argv.includes('--verbose');
const K = 10;

function dcg(relevances: number[]): number {
  return relevances.reduce((sum, rel, i) => sum + rel / Math.log2(i + 2), 0);
}

function ndcg(ranked: string[], expected: Set<string>): number {
  if (expected.size === 0) return 1;
  const gains = ranked.map((slug) => (expected.has(slug) ? 1 : 0));
  const ideal = Array.from({ length: Math.min(expected.size, ranked.length) }, () => 1);
  const idealDcg = dcg(ideal);
  return idealDcg === 0 ? 1 : dcg(gains) / idealDcg;
}

async function evaluate() {
  const service = new EmbeddingService();

  console.log(`Evaluating ${CASES.length} queries`);
  console.log(`Mode: ${baseline ? 'BASELINE (no $rerank)' : 'current pipeline'}`);
  console.log(`Threshold: ${STRONG_MATCH_THRESHOLD}\n`);

  let recall5 = 0;
  let recall10 = 0;
  let mrr = 0;
  let ndcgTotal = 0;
  let falseStrong = 0;
  let missedStrong = 0;
  let forbiddenStrong = 0;
  let noAnswerCorrect = 0;
  let noAnswerTotal = 0;
  let rerankedCount = 0;
  const failures: string[] = [];

  for (const testCase of CASES) {
    const { query, expected, forbidden = [] } = testCase;
    const expectedSet = new Set(expected);

    const { embedding } = await service.generateQueryEmbedding(query);
    const { results, reranked } = await searchRecipesHybrid(query, embedding, {
      limit: K,
      rerank: !baseline,
    });
    if (reranked) rerankedCount++;

    const ranked = results.map((r) => r.slug);
    const strong = results.filter((r) => r.strong);
    const strongSlugs = new Set(strong.map((r) => r.slug));

    // Retrieval quality, independent of the strong/weak split.
    const found5 = ranked.slice(0, 5).filter((s) => expectedSet.has(s)).length;
    const found10 = ranked.slice(0, 10).filter((s) => expectedSet.has(s)).length;
    if (expected.length > 0) {
      recall5 += found5 / Math.min(expected.length, 5);
      recall10 += found10 / Math.min(expected.length, 10);
      const firstHit = ranked.findIndex((s) => expectedSet.has(s));
      if (firstHit >= 0) mrr += 1 / (firstHit + 1);
    }
    ndcgTotal += ndcg(ranked.slice(0, K), expectedSet);

    // Presentation quality: what did we assert confidence in?
    const wrongStrong = [...strongSlugs].filter((s) => !expectedSet.has(s));
    const demoted = expected.filter((s) => ranked.includes(s) && !strongSlugs.has(s));
    const hitForbidden = forbidden.filter((s) => strongSlugs.has(s));

    falseStrong += wrongStrong.length;
    missedStrong += demoted.length;
    forbiddenStrong += hitForbidden.length;

    if (expected.length === 0) {
      noAnswerTotal++;
      if (strong.length === 0) noAnswerCorrect++;
    }

    if (hitForbidden.length > 0) {
      failures.push(`${query}: forbidden result shown as strong -> ${hitForbidden.join(', ')}`);
    }
    if (expected.length > 0 && found10 === 0) {
      failures.push(`${query}: no expected recipe in top ${K}`);
    }
    if (expected.length === 0 && strong.length > 0) {
      failures.push(`${query}: expected no strong matches, got ${strong.length}`);
    }

    if (verbose) {
      console.log(`── ${query}${testCase.note ? `  (${testCase.note})` : ''}`);
      results.slice(0, 5).forEach((r, i) => {
        const mark = expectedSet.has(r.slug) ? '✓' : ' ';
        const tier = r.strong ? 'STRONG' : 'weak  ';
        console.log(`   ${mark} ${i + 1}. ${tier} ${(r.score ?? 0).toFixed(4)}  ${r.slug}`);
      });
      console.log();
    }
  }

  const scored = CASES.filter((c) => c.expected.length > 0).length;
  const pct = (n: number) => (n * 100).toFixed(1) + '%';

  console.log('─'.repeat(58));
  console.log(`Recall@5       ${pct(recall5 / scored)}`);
  console.log(`Recall@10      ${pct(recall10 / scored)}`);
  console.log(`MRR            ${(mrr / scored).toFixed(3)}`);
  console.log(`NDCG@${K}       ${(ndcgTotal / CASES.length).toFixed(3)}`);
  console.log(`Reranked       ${rerankedCount}/${CASES.length} queries`);
  console.log('─'.repeat(58));
  console.log(`False-strong   ${falseStrong}   (noise shown as confident)`);
  console.log(`Missed-strong  ${missedStrong}   (correct but demoted)`);
  console.log(`Forbidden      ${forbiddenStrong}   (must be 0)`);
  console.log(`No-answer      ${noAnswerCorrect}/${noAnswerTotal} correctly returned nothing strong`);
  console.log('─'.repeat(58));

  if (failures.length > 0) {
    console.log('\nFailures:');
    failures.forEach((f) => console.log(`  ✗ ${f}`));
  } else {
    console.log('\nNo hard failures.');
  }

  return forbiddenStrong === 0 ? 0 : 1;
}

evaluate()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error('Eval failed:', err);
    process.exit(1);
  });
