/**
 * Recipe language constants.
 *
 * These live in their own dependency-free module because both server and client
 * code need them. `lib/bilingual.ts` constructs the Anthropic client at import
 * time, so a client component importing from there would pull the SDK into the
 * browser bundle. That is why `RecipePageClient` previously kept its own copy of
 * this set — and that copy silently went stale when 'es' was added, leaving
 * Spanish recipes rendering English-only with no bilingual view.
 *
 * Anything that needs to know which languages are bilingual imports from here.
 */

/**
 * Languages that get the side-by-side bilingual treatment: original text with an
 * English translation, plus per-step vocabulary. English recipes need no
 * translation, so 'en' is deliberately absent.
 */
export const BILINGUAL_LANGUAGES = new Set<string>(['it', 'fr', 'pt', 'es']);

export const LANGUAGE_NAMES: Record<string, string> = {
  it: 'Italian',
  fr: 'French',
  pt: 'Portuguese',
  es: 'Spanish',
};
