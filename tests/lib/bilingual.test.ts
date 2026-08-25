import { describe, it, expect, vi } from 'vitest';

// bilingual.ts constructs the Anthropic client at import time.
vi.mock('@/lib/anthropic', () => ({
  anthropic: { messages: { create: vi.fn() } },
}));

import {
  BILINGUAL_LANGUAGES,
  detectLanguageFromContent,
  languageMarkerScores,
  reconcileDetectedLanguage,
} from '@/lib/bilingual';

describe('BILINGUAL_LANGUAGES', () => {
  it('covers the four non-English recipe languages', () => {
    expect([...BILINGUAL_LANGUAGES].sort()).toEqual(['es', 'fr', 'it', 'pt']);
  });
});

describe('detectLanguageFromContent', () => {
  // ── regressions ────────────────────────────────────────────────────────────

  // `four` (French for oven) was in the French marker list and matched the
  // English number, so English recipes were classified French.
  it('does not read the English word "four" as French', () => {
    const content =
      '## Ingredients\n- four cloves garlic\n- four tomatoes\n\n' +
      '## Preparation Steps\n1. Bake in the oven for four minutes.';

    expect(detectLanguageFromContent('Roast Chicken', content)).toBe('en');
  });

  it('classifies a Mexican recipe written in English as English', () => {
    const content =
      '## Ingredients\n- 4 pounds pork shoulder\n- 2 onions\n- four bay leaves\n' +
      '- 1 cinnamon stick\n\n## Preparation Steps\n1. Simmer until tender.';

    expect(detectLanguageFromContent('Carnitas', content)).toBe('en');
  });

  // `ingredientes` was in both the pt and es lists with pt tested first.
  it('classifies Spanish as Spanish rather than Portuguese', () => {
    const content =
      '## Ingredients\n- 375 gramos de lentejas\n- 1 cebolla picada\n' +
      '- 2 cucharadas de aceite de oliva\n- 3 dientes de ajo\n\n' +
      '## Preparation Steps\n1. Sofreír la cebolla en la sartén.';

    expect(detectLanguageFromContent('Lentejas', content)).toBe('es');
  });

  it('still classifies genuine Portuguese as Portuguese', () => {
    const content =
      'Modo de preparo\n- 2 colheres de azeite\n- 1 cebola\n- 3 dentes de alho\n' +
      '1. Refogue a cebola na panela. Cozinhe por 20 minutos.';

    expect(detectLanguageFromContent('Feijoada', content)).toBe('pt');
  });

  it('classifies an Italian recipe as Italian, not French', () => {
    const content =
      '## Ingredients\nPer 4 persone\n- 500 g di carne macinata di manzo\n' +
      '- 1 cipolla\n- olio di oliva\n- formaggio grattugiato\n' +
      '1. Soffriggere la cipolla nel tegame.';

    expect(detectLanguageFromContent('Polpette Al Ragù', content)).toBe('it');
  });

  it('classifies French as French', () => {
    const content =
      'Ingrédients\n- 200 g de beurre\n- 2 oignons\n- 3 cuillères de crème\n' +
      'Préparation\n1. Faites revenir les oignons à feu doux, puis mélanger.';

    expect(detectLanguageFromContent('Boeuf Bourguignon', content)).toBe('fr');
  });

  // A foreign dish name in the title must not decide the language: this recipe
  // is written in English but its title alone matched two Italian markers.
  it('ignores the title, which is a foreign dish name even in English recipes', () => {
    const content =
      '## Ingredients\n- 500 g spaghetti\n- 7 to 8 tablespoons confit oil, from the jar\n' +
      '- 1 teaspoon chili flakes, to taste\n\n## Preparation Steps\n1. Boil the pasta.';

    expect(detectLanguageFromContent('Spaghetti Aglio E Olio', content)).toBe('en');
    expect(detectLanguageFromContent('Ossobucco & Gremolata', content)).toBe('en');
  });

  it('detects language from the body even when the title is English', () => {
    const content =
      '- 1 cebolla picada\n- 2 cucharadas de aceite de oliva\n1. Sofreír en la sartén.';

    expect(detectLanguageFromContent('Oxtail Stew', content)).toBe('es');
  });

  // ── thresholding ───────────────────────────────────────────────────────────

  it('requires more than one marker before claiming a language', () => {
    // A single loanword in an otherwise English recipe proves nothing.
    const content = '## Ingredients\n- 1 cup farina\n\n## Steps\n1. Mix and bake.';
    expect(detectLanguageFromContent('Pancakes', content)).toBe('en');
  });

  it('defaults to English for text with no markers', () => {
    expect(detectLanguageFromContent('Banana Bread', 'Mash bananas. Add flour. Bake.')).toBe('en');
  });

  it('handles empty input', () => {
    expect(detectLanguageFromContent('', '')).toBe('en');
  });

  it('picks the strongest language when several score', () => {
    // Italian-dominant text that also contains a couple of Spanish-ish tokens.
    const content =
      'Ingredienti\n- 1 cipolla\n- aglio\n- olio\n- pomodoro\n' +
      'Preparazione: soffriggere e cuocete. Mezclar al gusto.';

    expect(detectLanguageFromContent('Ragù', content)).toBe('it');
  });
});

describe('languageMarkerScores', () => {
  it('reports per-language marker counts for repair tooling', () => {
    const scores = languageMarkerScores('Lentejas', '1 cebolla picada, 2 cucharadas de aceite de oliva');

    expect(scores.es).toBeGreaterThan(0);
    expect(scores.es).toBeGreaterThan(scores.pt);
    expect(Object.keys(scores).sort()).toEqual(['es', 'fr', 'it', 'pt']);
  });
});

describe('reconcileDetectedLanguage', () => {
  const spanish =
    'Ingredientes: 2 cucharadas de aceite de oliva, 1 cebolla picada. ' +
    'Preparación: sofreír la cebolla hasta que esté dorada, añadir el pimentón.';

  it('passes a non-English verdict straight through', () => {
    expect(reconcileDetectedLanguage('it', spanish)).toEqual({ language: 'it', overridden: false });
  });

  // A wrong 'en' is the damaging direction: it skips translation and stores
  // foreign text in `content`.
  it('overrides en when the markers clearly disagree', () => {
    expect(reconcileDetectedLanguage('en', spanish)).toEqual({ language: 'es', overridden: true });
  });

  it('leaves en alone for genuinely English content', () => {
    const english = 'Ingredients: 2 tablespoons olive oil, 1 chopped onion. Saute until golden.';
    expect(reconcileDetectedLanguage('en', english)).toEqual({ language: 'en', overridden: false });
  });

  // One loanword must not trigger a translation of an English recipe.
  it('leaves en alone when only a single marker matches', () => {
    const english = 'Ingredients: 700 g white beans, 1 onion. Cook until tender, al gusto.';
    expect(reconcileDetectedLanguage('en', english)).toEqual({ language: 'en', overridden: false });
  });

  it('never overrides a non-English verdict with en', () => {
    const english = 'Ingredients: flour, salt, eggs. Mix and bake.';
    expect(reconcileDetectedLanguage('es', english)).toEqual({ language: 'es', overridden: false });
  });
});
