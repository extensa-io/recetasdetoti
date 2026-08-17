import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/anthropic', () => ({
  anthropic: { messages: { create: vi.fn() } },
}));

import { BILINGUAL_LANGUAGES, LANGUAGE_NAMES } from '@/lib/languages';
import {
  BILINGUAL_LANGUAGES as reExportedLanguages,
  LANGUAGE_NAMES as reExportedNames,
} from '@/lib/bilingual';

describe('language constants', () => {
  it('marks it/fr/pt/es as bilingual and excludes English', () => {
    expect([...BILINGUAL_LANGUAGES].sort()).toEqual(['es', 'fr', 'it', 'pt']);
    expect(BILINGUAL_LANGUAGES.has('en')).toBe(false);
  });

  it('names every bilingual language', () => {
    for (const code of BILINGUAL_LANGUAGES) {
      expect(LANGUAGE_NAMES[code]).toBeTruthy();
    }
  });

  // Drift guard. RecipePageClient used to keep its own hardcoded
  // new Set(['it','fr','pt']), which went stale when 'es' was added and left
  // Spanish recipes rendering English-only with no bilingual view. Every consumer
  // must resolve to this one object, not a copy of it.
  it('is the same object everywhere, not a duplicated literal', () => {
    expect(reExportedLanguages).toBe(BILINGUAL_LANGUAGES);
    expect(reExportedNames).toBe(LANGUAGE_NAMES);
  });
});
