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

/**
 * Chrome for the side-by-side bilingual view: the flag and native language name
 * on the original column, the divider glyph, and the original-language section
 * headings paired with their English counterparts. These were hardcoded to
 * Italian in `BilingualRecipeContent`, so a Spanish recipe was headed
 * "Ingredienti · Ingredients". Every bilingual language needs an entry here.
 */
export interface LanguageUiStrings {
  flag: string;
  nativeName: string;
  dividerIcon: string;
  ingredients: string;
  method: string;
  vocabulary: string;
}

export const LANGUAGE_UI: Record<string, LanguageUiStrings> = {
  it: {
    flag: '🇮🇹',
    nativeName: 'Italiano',
    dividerIcon: '🍝',
    ingredients: 'Ingredienti',
    method: 'Preparazione',
    vocabulary: 'Vocabolario chiave',
  },
  fr: {
    flag: '🇫🇷',
    nativeName: 'Français',
    dividerIcon: '🥐',
    ingredients: 'Ingrédients',
    method: 'Préparation',
    vocabulary: 'Vocabulaire clé',
  },
  pt: {
    flag: '🇵🇹',
    nativeName: 'Português',
    dividerIcon: '🫘',
    ingredients: 'Ingredientes',
    method: 'Preparo',
    vocabulary: 'Vocabulário essencial',
  },
  es: {
    flag: '🇪🇸',
    nativeName: 'Español',
    dividerIcon: '🥘',
    ingredients: 'Ingredientes',
    method: 'Preparación',
    vocabulary: 'Vocabulario clave',
  },
};

/** Falls back to neutral chrome so an unmapped language never shows another one's. */
export function getLanguageUi(language: string): LanguageUiStrings {
  return (
    LANGUAGE_UI[language] ?? {
      flag: '🌐',
      nativeName: (LANGUAGE_NAMES[language] ?? language).toUpperCase(),
      dividerIcon: '🍴',
      ingredients: 'Ingredients',
      method: 'Method',
      vocabulary: 'Key vocabulary',
    }
  );
}
