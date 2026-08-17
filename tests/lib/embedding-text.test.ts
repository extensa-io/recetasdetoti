import { describe, it, expect } from 'vitest';
import { buildEmbeddingText, normalizeIngredient } from '@/lib/embedding-text';

const SNAPPER = `## Ingredients

### For the fish
- 2 whole red snappers (about 1 lb each), cleaned
- 3 cloves garlic, minced
- 1/2 cup vegetable oil for frying

### For the mojo
- 1 ripe avocado, diced
- 1 cup fresh pineapple

## Preparation Steps

1. Preheat the oil to 350F.
2. Season the fish generously with salt to taste.
3. Fry for 6 minutes per side until golden.

## Notes

Best served immediately.`;

describe('normalizeIngredient', () => {
  it('strips quantity, unit and preparation notes', () => {
    expect(normalizeIngredient('2 whole red snappers (about 1 lb each), cleaned'))
      .toBe('red snappers');
    expect(normalizeIngredient('3 cloves garlic, minced')).toBe('garlic');
    expect(normalizeIngredient('1/2 cup vegetable oil for frying')).toBe('vegetable oil');
  });

  it('handles unicode fractions and mixed numbers', () => {
    expect(normalizeIngredient('¼ tsp ground cinnamon')).toBe('cinnamon');
    expect(normalizeIngredient('2 1/2 cups all-purpose flour')).toBe('all-purpose flour');
  });

  it('strips stacked qualifiers', () => {
    expect(normalizeIngredient('1 cup freshly ground black pepper')).toBe('black pepper');
  });

  it('strips both halves of a quantity range', () => {
    expect(normalizeIngredient('1 ¼ to 1 ½ pounds pasta')).toBe('pasta');
    expect(normalizeIngredient('2 or 3 cloves garlic')).toBe('garlic');
  });

  it('strips nested quantities and units', () => {
    expect(normalizeIngredient('2 cans of 400g tomatoes')).toBe('tomatoes');
  });

  it('leaves quantity-less lines usable', () => {
    expect(normalizeIngredient('Salt to taste')).toBe('salt to taste');
  });

  it('never reduces a line to an empty string', () => {
    expect(normalizeIngredient('2 large')).not.toBe('');
    expect(normalizeIngredient('fresh')).not.toBe('');
  });
});

describe('buildEmbeddingText', () => {
  it('leads with the title and includes discriminating metadata', () => {
    const card = buildEmbeddingText({
      title: 'Puerto Rican Fried Red Snapper',
      content: SNAPPER,
      cuisine: 'Puerto Rican',
      difficulty: 'medium',
      servings: '4',
      prepTime: '20 minutes',
      cookTime: '25 minutes',
    });

    expect(card.split('\n')[0]).toBe('Puerto Rican Fried Red Snapper');
    expect(card).toContain('Cuisine: Puerto Rican');
    expect(card).toContain('serves 4 | prep 20 minutes | cook 25 minutes | medium difficulty');
  });

  it('includes ingredients from every sub-group, normalised', () => {
    const card = buildEmbeddingText({ title: 'Snapper', content: SNAPPER });

    expect(card).toContain('red snappers');
    expect(card).toContain('garlic');
    expect(card).toContain('avocado');
    expect(card).toContain('pineapple');
  });

  it('excludes preparation steps and notes', () => {
    const card = buildEmbeddingText({ title: 'Snapper', content: SNAPPER });

    expect(card).not.toContain('Preheat');
    expect(card).not.toContain('golden');
    expect(card).not.toContain('Best served');
  });

  it('tags dish type so semantic and lexical retrieval agree', () => {
    const card = buildEmbeddingText({ title: 'Snapper', content: SNAPPER });
    expect(card).toContain('Dish type: fish seafood');
  });

  it('includes the original-language name for a translated recipe', () => {
    const card = buildEmbeddingText({
      title: 'Fried Red Snapper',
      content: SNAPPER,
      originalContent: '# Chillo Frito\n\n## Ingredientes\n\n- 2 pargos enteros',
    });

    expect(card).toContain('Also known as: Chillo Frito');
  });

  it('omits the alias line when the original title matches the English one', () => {
    const card = buildEmbeddingText({
      title: 'Lentejas',
      content: '## Ingredients\n\n- 1 cup lentils',
      originalContent: '# Lentejas\n\n## Ingredientes\n\n- 1 taza de lentejas',
    });

    expect(card).not.toContain('Also known as');
  });

  it('carries original-language ingredients from bilingual pairs', () => {
    const card = buildEmbeddingText({
      title: 'Fried Red Snapper',
      content: SNAPPER,
      bilingualData: {
        ingredients: [
          { original: '2 pargos enteros', english: '2 whole red snappers' },
          { original: '3 dientes de ajo', english: '3 cloves garlic' },
        ],
      },
    });

    expect(card).toContain('Ingredients (original language):');
    // This is what lets a query for "pargo" reach an English-titled recipe.
    expect(card).toContain('pargos enteros');
    expect(card).toContain('dientes de ajo');
  });

  it('falls back to parsing originalContent when bilingual pairs are absent', () => {
    const card = buildEmbeddingText({
      title: 'Fried Red Snapper',
      content: SNAPPER,
      originalContent: '# Chillo Frito\n\n## Ingredientes\n\n- 2 pargos enteros\n- sal',
    });

    expect(card).toContain('pargos enteros');
  });

  it('omits empty sections rather than emitting blank labels', () => {
    const card = buildEmbeddingText({ title: 'Mystery Dish', content: 'No structure here.' });

    expect(card).toBe('Mystery Dish');
  });

  it('caps ingredients and total length', () => {
    const many = `## Ingredients\n\n${Array.from(
      { length: 200 },
      (_, i) => `- ${i + 1} cups ingredient${i}`
    ).join('\n')}`;

    const card = buildEmbeddingText({ title: 'Long', content: many });

    expect(card.length).toBeLessThanOrEqual(4000);
    expect(card).toContain('ingredient0');
    expect(card).not.toContain('ingredient99');
  });

  it('is deterministic', () => {
    const input = { title: 'Snapper', content: SNAPPER, cuisine: 'Puerto Rican' };
    expect(buildEmbeddingText(input)).toBe(buildEmbeddingText(input));
  });
});
