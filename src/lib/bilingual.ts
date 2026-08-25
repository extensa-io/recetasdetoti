import { anthropic } from '@/lib/anthropic';
import { parseModelJson } from '@/lib/model-json';
import type { BilingualData, RecipeLanguage } from '@/server/models/recipe.model';

// Re-exported so existing server-side imports keep working. The definitions live
// in lib/languages.ts, which has no dependencies, so client components can share
// them without pulling in the Anthropic SDK.
export { BILINGUAL_LANGUAGES, LANGUAGE_NAMES } from '@/lib/languages';

import { LANGUAGE_NAMES } from '@/lib/languages';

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
    return parseModelJson<BilingualData>(raw);
  } catch (error) {
    console.error('generateBilingualData failed:', error);
    return null;
  }
}

/**
 * Detect a recipe's language with Claude rather than keyword heuristics.
 *
 * Use this anywhere the answer determines whether content gets rewritten. The
 * heuristic below is fine for labelling but too crude to translate on: it cannot
 * tell an English recipe full of Italian ingredient names from an Italian one.
 *
 * Returns 'other' for a language the app does not model, so callers can skip
 * rather than mistranslate.
 */
export async function detectLanguageWithAI(
  title: string,
  content: string
): Promise<RecipeLanguage | 'other'> {
  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-5',
    max_tokens: 16,
    messages: [
      {
        role: 'user',
        content: `What language is the BODY of this recipe written in?

Judge by the ingredient lines and the preparation steps. Ignore the title, which
is often a foreign dish name in an otherwise English recipe. Ignore English
section headers such as "## Ingredients" — those are added by our formatter and
say nothing about the recipe's language.

Answer with exactly one code and nothing else: it, fr, pt, es, en, or other.

TITLE: ${title}

BODY:
${content.slice(0, 6000)}`,
      },
    ],
  });

  const raw = response.content[0].type === 'text' ? response.content[0].text.trim().toLowerCase() : '';
  const match = raw.match(/\b(it|fr|pt|es|en|other)\b/);
  return (match?.[1] ?? 'other') as RecipeLanguage | 'other';
}

/**
 * Translate a recipe to English, preserving structure and detail.
 *
 * Shared so the prompt lives in one place: `POST /api/recipes` and
 * `repair-recipe-languages.ts` both translate through here, so a change to the
 * wording applies to new recipes and repaired ones alike.
 *
 * Note that `POST /api/recipes/[slug]/bilingual` does NOT translate — it only
 * generates `bilingualData` from whatever text it is given. That is why the
 * repair script exists.
 */
export async function translateRecipeToEnglish(text: string): Promise<string> {
  const response = await anthropic.messages.create({
    model: 'claude-sonnet-4-5',
    max_tokens: 8000,
    messages: [
      {
        role: 'user',
        content: `Translate the following recipe to English. Preserve the exact structure, formatting, and all details. Only translate the text, do not add or remove anything. Do not translate the recipe's title if it is a proper dish name — leave it as written.\n\nRecipe to translate:\n${text}`,
      },
    ],
  });

  const translated = response.content[0].type === 'text' ? response.content[0].text.trim() : '';
  if (!translated) throw new Error('Translation returned empty text');
  return translated;
}

/**
 * Language markers, scored rather than matched first-wins.
 *
 * Every term here must be unambiguous: it must not be an English word, and it
 * must not be shared with another language in this list. The previous
 * first-match implementation failed on both counts — `four` (French for oven)
 * matched the English number in "four cloves", classifying English recipes as
 * French, and `ingredientes` sat in both the Portuguese and Spanish lists with
 * Portuguese tested first, so every Spanish recipe came out Portuguese.
 *
 * Spanish and Portuguese overlap heavily, so each keeps only terms the other
 * does not use (es `cebolla`/`aceite` vs pt `cebola`/`azeite`).
 */
const LANGUAGE_MARKERS: Record<'it' | 'fr' | 'pt' | 'es', RegExp[]> = {
  it: [
    /\bingredienti\b/, /\bpreparazione\b/, /\bcuocete\b/, /\bmettete\b/,
    /\baggiungete\b/, /\brosolare\b/, /\bsfumare\b/, /\bsoffriggere\b/,
    /\btegame\b/, /\bcipolla\b/, /\baglio\b/, /\bpomodoro\b/, /\bformaggio\b/,
    /\bgrattugiato\b/, /\bcucchiai?\b/, /\bolio\b/, /\bburro\b/, /\bfarina\b/,
    /\bdi manzo\b/, /\bper 4 persone\b/,
  ],
  fr: [
    /\bingrédients\b/, /\bpréparation\b/, /\bfaites\b/, /\bmettez\b/,
    /\bajoutez\b/, /\bcuire\b/, /\bfaire revenir\b/, /\bpoêle\b/,
    /\bfeu doux\b/, /\bbeurre\b/, /\boignons?\b/, /\bcuillères?\b/,
    /\bmélanger\b/, /\bremuer\b/, /\bfarine\b/, /\bcrème\b/,
  ],
  pt: [
    /\bmodo de preparo\b/, /\bpreparo\b/, /\bcozinhe\b/, /\bcoloque\b/,
    /\bpanela\b/, /\bfrigideira\b/, /\bazeite\b/, /\brefogue\b/,
    /\bcebola\b/, /\balho\b/, /\bcolheres?\b/, /\bmanteiga\b/, /\baçúcar\b/,
    /\bfeijão\b/, /\bcolher de sopa\b/,
  ],
  es: [
    /\bpreparación\b/, /\bsartén\b/, /\bsofreír\b/, /\brehogar\b/,
    /\bañad(?:ir|e|a)\b/, /\bcebolla\b/, /\bpimentón\b/, /\bcucharadas?\b/,
    /\bcucharaditas?\b/, /\baceite de oliva\b/, /\bgramos de\b/, /\btaza de\b/,
    /\bdientes? de ajo\b/, /\bpicad[oa]s?\b/, /\bcocinar\b/, /\bmezclar\b/,
    /\bal gusto\b/, /\bhasta que\b/,
  ],
};

/**
 * Minimum distinct markers before a non-English language is claimed. One match
 * is too easy to hit by coincidence (a single loanword in an English recipe).
 */
const MIN_MARKER_HITS = 2;

/**
 * Detect recipe language from content using keyword heuristics.
 *
 * Scores every language and returns the strongest, so a stray loanword no longer
 * decides the outcome. Falls back to 'en' when nothing scores convincingly.
 *
 * `title` is accepted for call-site compatibility but deliberately NOT scored.
 * Recipe titles are foreign dish names even in English recipes — "Spaghetti
 * Aglio E Olio" is written in English but its title alone matched two Italian
 * markers, which was enough to misclassify it. Only the body decides.
 *
 * This is a heuristic and remains wrong on short or heavily anglicised recipes.
 * Anything that rewrites recipe content must use AI detection (as
 * `POST /api/recipes` does) rather than trusting this.
 */
export function detectLanguageFromContent(_title: string, content: string): RecipeLanguage {
  const text = content.toLowerCase();

  let best: RecipeLanguage = 'en';
  let bestScore = 0;

  for (const [language, markers] of Object.entries(LANGUAGE_MARKERS)) {
    const score = markers.reduce((n, marker) => (marker.test(text) ? n + 1 : n), 0);
    if (score > bestScore) {
      bestScore = score;
      best = language as RecipeLanguage;
    }
  }

  return bestScore >= MIN_MARKER_HITS ? best : 'en';
}

/**
 * Second-guess an `'en'` language verdict using the marker heuristic.
 *
 * AI detection decides whether content gets rewritten, so it stays in charge —
 * but a wrong `'en'` is uniquely damaging: it skips translation and bilingual
 * generation, and stores foreign text in `content`, silently violating the
 * invariant. That is a defect the user only discovers later, when the recipe
 * renders monolingual and foreign search terms cannot find it.
 *
 * A wrong non-English verdict is self-correcting by comparison: translation runs
 * and the reviewer sees the result. So the asymmetry is deliberate — markers can
 * only ever override `'en'`, never the other way round, and only at
 * `MIN_MARKER_HITS` distinct markers, the same bar `detectLanguageFromContent`
 * uses.
 *
 * Returns the language to act on, plus whether the heuristic overrode the model,
 * so the caller can log it.
 */
export function reconcileDetectedLanguage(
  detected: string,
  content: string
): { language: string; overridden: boolean } {
  if (detected !== 'en') return { language: detected, overridden: false };

  const heuristic = detectLanguageFromContent('', content);
  if (heuristic === 'en') return { language: 'en', overridden: false };

  return { language: heuristic, overridden: true };
}

/**
 * Distinct-marker counts per language. Exposed for the data-repair script, which
 * needs to see how confident (or ambiguous) a classification was.
 */
export function languageMarkerScores(_title: string, content: string): Record<string, number> {
  const text = content.toLowerCase();
  return Object.fromEntries(
    Object.entries(LANGUAGE_MARKERS).map(([language, markers]) => [
      language,
      markers.reduce((n, marker) => (marker.test(text) ? n + 1 : n), 0),
    ])
  );
}
