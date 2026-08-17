#!/usr/bin/env tsx

/**
 * Reports what real searches actually did.
 *
 * Every relevance judgement in this project so far has been hand-written: 32
 * queries invented by an assistant, with expected results assembled by reading
 * slugs. This reads the search log instead, so tuning decisions rest on what
 * people searched for and which result they chose.
 *
 *   tsx --env-file=.env scripts/search-stats.ts
 *   tsx --env-file=.env scripts/search-stats.ts --days 7
 *
 * The two sections that matter most:
 *   "no confident answer"  queries that returned zero strong matches. Either the
 *                          recipe is missing, or retrieval failed. Check them.
 *   "clicked a weak result" the reranker demoted something the user wanted, so
 *                          STRONG_MATCH_THRESHOLD is too high for that query.
 */

import { getDb } from '../src/lib/mongodb';
import { STRONG_MATCH_THRESHOLD } from '../src/server/models/recipe.model';

const daysArg = process.argv.indexOf('--days');
const days = daysArg > -1 ? Number(process.argv[daysArg + 1]) : 30;

async function stats() {
  const db = await getDb();
  const logs = db.collection('searchlogs');

  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const entries = await logs.find({ createdAt: { $gte: since } }).toArray();

  if (entries.length === 0) {
    console.log(`No searches logged in the last ${days} day(s).`);
    console.log('Logging was added recently — run some searches on the site first.');
    return 0;
  }

  console.log(`${entries.length} search(es) in the last ${days} day(s)`);
  console.log(`Threshold: ${STRONG_MATCH_THRESHOLD}\n`);

  // ── volume and latency ─────────────────────────────────────────────────────

  const times = entries.map((e: any) => e.responseTime ?? 0).filter(Boolean).sort((a, b) => a - b);
  const median = times.length ? times[Math.floor(times.length / 2)] : 0;
  const p95 = times.length ? times[Math.floor(times.length * 0.95)] : 0;
  const rerankedCount = entries.filter((e: any) => e.reranked).length;

  console.log(`Latency        median ${median}ms | p95 ${p95}ms`);
  console.log(`Reranked       ${rerankedCount}/${entries.length}`);
  if (rerankedCount < entries.length) {
    console.log('  ! some searches fell back to unreranked fusion — check $rerank availability');
  }

  // ── clickthrough ───────────────────────────────────────────────────────────

  const withClicks = entries.filter((e: any) => e.clickedResults?.length > 0);
  const ctr = (withClicks.length / entries.length) * 100;

  const positions = withClicks.flatMap((e: any) =>
    e.clickedResults.map((c: any) => c.position)
  );
  const meanPosition = positions.length
    ? positions.reduce((a: number, b: number) => a + b, 0) / positions.length
    : 0;
  const firstPosition = positions.filter((p: number) => p === 1).length;

  console.log(`\nClickthrough   ${ctr.toFixed(1)}% of searches led to a click`);
  if (positions.length > 0) {
    console.log(`Mean position  ${meanPosition.toFixed(2)}`);
    console.log(`Position 1     ${((firstPosition / positions.length) * 100).toFixed(1)}% of clicks`);
  }

  // ── queries with no confident answer ───────────────────────────────────────

  const noStrong = entries.filter((e: any) => (e.strongCount ?? 0) === 0);
  if (noStrong.length > 0) {
    const grouped = new Map<string, number>();
    for (const entry of noStrong as any[]) {
      grouped.set(entry.query, (grouped.get(entry.query) ?? 0) + 1);
    }
    console.log(`\nNo confident answer (${noStrong.length} searches, ${grouped.size} distinct):`);
    [...grouped.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .forEach(([query, n]) => console.log(`  ${String(n).padStart(3)}x  ${query}`));
    console.log('  -> missing recipe, or a retrieval failure worth adding to eval-search.ts');
  }

  // ── clicks on demoted results ──────────────────────────────────────────────

  const weakClicks: string[] = [];
  for (const entry of entries as any[]) {
    for (const click of entry.clickedResults ?? []) {
      const shown = (entry.results ?? []).find((r: any) => r.position === click.position);
      if (shown && shown.strong === false) {
        weakClicks.push(`${entry.query} -> ${shown.slug} (pos ${click.position}, score ${(shown.score ?? 0).toFixed(3)})`);
      }
    }
  }

  if (weakClicks.length > 0) {
    console.log(`\nClicked a weak result (${weakClicks.length}) — threshold may be too high:`);
    weakClicks.slice(0, 20).forEach((w) => console.log(`  ${w}`));
  }

  // ── top queries ────────────────────────────────────────────────────────────

  const byQuery = new Map<string, number>();
  for (const entry of entries as any[]) {
    byQuery.set(entry.query, (byQuery.get(entry.query) ?? 0) + 1);
  }

  console.log('\nTop queries:');
  [...byQuery.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .forEach(([query, n]) => console.log(`  ${String(n).padStart(3)}x  ${query}`));

  return 0;
}

stats()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error('search-stats failed:', err);
    process.exit(1);
  });
