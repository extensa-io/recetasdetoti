#!/usr/bin/env tsx

/**
 * Repairs recipes whose `content` holds original-language text.
 *
 * The documented invariant is `content` = English, `originalContent` = original.
 * The bulk markdown importer never translated, so every non-English recipe it
 * created violates that: the Spanish or Italian text sits in `content` and
 * `originalContent` is empty. The bilingual route then compounded it by setting
 * `language` and `bilingualData` without translating or populating
 * `originalContent`.
 *
 * For each affected recipe this moves the original text into `originalContent`,
 * writes an English translation into `content`, generates `bilingualData`, sets
 * `language`, and regenerates `searchText`.
 *
 *   tsx --env-file=.env scripts/repair-recipe-languages.ts --dry-run
 *   tsx --env-file=.env scripts/repair-recipe-languages.ts
 *
 * TITLES ARE NEVER TOUCHED. Original-language titles are intentional.
 *
 * Embeddings are NOT regenerated here — run `npm run reembed-recipes` afterwards,
 * which already rebuilds every vector from the repaired fields.
 *
 * Safety properties:
 *  - copies `recipes` to a timestamped backup collection first, and aborts if the
 *    copy does not match the source count
 *  - idempotent: a recipe already satisfying the invariant is skipped, so the
 *    script is safely re-runnable after a partial failure
 *  - per-recipe error isolation: one bad translation does not abort the batch
 *  - language is decided by Claude, not the keyword heuristic, because the
 *    heuristic cannot distinguish an English recipe full of Italian ingredient
 *    names from a genuinely Italian one
 */

import { getDb } from '../src/lib/mongodb';
import {
  BILINGUAL_LANGUAGES,
  detectLanguageWithAI,
  generateBilingualData,
  languageMarkerScores,
  translateRecipeToEnglish,
} from '../src/lib/bilingual';
import { buildSearchText } from '../src/lib/search-text';

const dryRun = process.argv.includes('--dry-run');

interface Candidate {
  _id: any;
  slug: string;
  title: string;
  content: string;
  originalContent?: string;
  language?: string;
  markerScores: Record<string, number>;
}

/**
 * A recipe needs repair when its body is not English and the original text has
 * not been preserved separately. `originalContent === content` counts as not
 * preserved: that is the importer's signature, where it copied the untranslated
 * text into both fields.
 */
function needsRepair(doc: { content?: string; originalContent?: string }): boolean {
  const { content, originalContent } = doc;
  if (!content) return false;
  return !originalContent || originalContent.trim() === content.trim();
}

async function backup(db: Awaited<ReturnType<typeof getDb>>): Promise<string> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const name = `recipes_backup_${stamp}`;

  const source = db.collection('recipes');
  const sourceCount = await source.countDocuments({});

  await source.aggregate([{ $out: name }]).toArray();

  const backupCount = await db.collection(name).countDocuments({});
  if (backupCount !== sourceCount) {
    throw new Error(`Backup verification failed: ${backupCount} docs copied, expected ${sourceCount}`);
  }

  console.log(`Backup: ${name} (${backupCount} documents verified)\n`);
  return name;
}

async function repair() {
  const db = await getDb();
  const recipes = db.collection('recipes');

  const docs = await recipes
    .find(
      {},
      {
        projection: {
          _id: 1,
          slug: 1,
          title: 1,
          content: 1,
          originalContent: 1,
          language: 1,
        },
      }
    )
    .toArray();

  // Pre-filter with the heuristic to avoid an AI call per recipe. The bar is
  // deliberately low — any single foreign marker qualifies — because a false
  // negative here means a recipe never gets repaired at all, whereas a false
  // positive only costs one detection call that will answer 'en'.
  const possible: Candidate[] = [];
  let alreadyCorrect = 0;

  for (const doc of docs as any[]) {
    if (!needsRepair(doc)) {
      alreadyCorrect++;
      continue;
    }
    const markerScores = languageMarkerScores(doc.title ?? '', doc.content ?? '');
    if (Math.max(...Object.values(markerScores)) < 1) continue;
    possible.push({ ...doc, markerScores } as Candidate);
  }

  console.log(`${docs.length} recipes total`);
  console.log(`  ${alreadyCorrect} already satisfy the invariant (skipped)`);
  console.log(`  ${possible.length} show foreign-language markers -> checking with Claude\n`);

  // ── AI adjudication ────────────────────────────────────────────────────────

  const confirmed: (Candidate & { language: string })[] = [];

  for (const candidate of possible) {
    let detected: string;
    try {
      detected = await detectLanguageWithAI(candidate.title, candidate.content);
    } catch (err) {
      console.error(`  ! ${candidate.title}: detection failed -`, err instanceof Error ? err.message : err);
      continue;
    }

    const heuristic = Object.entries(candidate.markerScores).sort((a, b) => b[1] - a[1])[0];
    const agreement = heuristic[0] === detected ? '' : `  (heuristic said ${heuristic[0]}:${heuristic[1]})`;

    if (detected === 'en') {
      console.log(`  = ${candidate.title}: English${agreement}`);
      continue;
    }
    if (detected === 'other' || !BILINGUAL_LANGUAGES.has(detected)) {
      console.log(`  ? ${candidate.title}: '${detected}' not modelled, skipping${agreement}`);
      continue;
    }

    console.log(`  → ${candidate.title}: ${detected}${agreement}`);
    confirmed.push({ ...candidate, language: detected });
  }

  console.log(`\n${confirmed.length} recipe(s) need repair.\n`);
  if (confirmed.length === 0) return 0;

  // ── translate ──────────────────────────────────────────────────────────────

  if (!dryRun) await backup(db);

  let repaired = 0;
  const failures: string[] = [];

  for (const recipe of confirmed) {
    const label = `${recipe.title} (${recipe.language})`;
    try {
      const originalContent = recipe.content;
      const english = await translateRecipeToEnglish(originalContent);

      if (dryRun) {
        console.log(`──── ${label} ${'─'.repeat(Math.max(0, 50 - label.length))}`);
        console.log('  ORIGINAL:');
        console.log('    ' + originalContent.replace(/\s+/g, ' ').slice(0, 260));
        console.log('  TRANSLATED:');
        console.log('    ' + english.replace(/\s+/g, ' ').slice(0, 260));
        console.log();
        repaired++;
        continue;
      }

      // Bilingual data is generated from the ORIGINAL text, and searchText needs
      // it, so it must come before the write rather than in a later pass.
      const bilingualData = await generateBilingualData(originalContent, recipe.language);
      if (!bilingualData) {
        throw new Error('bilingual data generation returned null');
      }

      const searchText = buildSearchText(recipe.title, english, {
        originalContent,
        bilingualData,
      });

      await recipes.updateOne(
        { _id: recipe._id },
        {
          $set: {
            content: english,
            originalContent,
            bilingualData,
            language: recipe.language,
            searchText,
            updatedAt: new Date(),
          },
        }
      );

      console.log(`  ✓ ${label}`);
      repaired++;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`  ✗ ${label}: ${message}`);
      failures.push(`${recipe.slug}: ${message}`);
    }
  }

  console.log(`\n${'─'.repeat(58)}`);
  if (dryRun) {
    console.log(`Dry run. ${repaired} recipe(s) would be repaired. Nothing written.`);
    console.log('Titles are never modified.');
    return 0;
  }

  console.log(`Repaired ${repaired}/${confirmed.length} recipe(s).`);
  if (failures.length > 0) {
    console.log('\nFailures (re-run to retry — the script is idempotent):');
    failures.forEach((f) => console.log(`  ✗ ${f}`));
  }
  console.log('\nNext: npm run reembed-recipes   (vectors are now stale)');
  console.log('Then: npm run eval-search       (confirm no relevance regression)');

  return failures.length > 0 ? 1 : 0;
}

repair()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error('\nRepair failed:', err);
    process.exit(1);
  });
