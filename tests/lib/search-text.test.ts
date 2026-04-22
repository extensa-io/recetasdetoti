import { describe, it, expect } from 'vitest';
import { buildSearchText } from '@/lib/search-text';

describe('buildSearchText', () => {
  // ── markdown stripping ────────────────────────────────────────────────────

  it('strips markdown headings', () => {
    const result = buildSearchText('My Recipe', '## Ingredients\n### Steps');
    expect(result).not.toMatch(/#{1,6}/);
  });

  it('strips bold and italic markers', () => {
    const result = buildSearchText('Recipe', '**bold** and *italic*');
    expect(result).toContain('bold');
    expect(result).toContain('italic');
    expect(result).not.toContain('**');
    expect(result).not.toContain('*');
  });

  it('strips list markers', () => {
    const result = buildSearchText('Recipe', '- item one\n- item two\n1. step one');
    expect(result).toContain('item one');
    expect(result).not.toMatch(/^- /m);
  });

  it('lowercases the output', () => {
    const result = buildSearchText('CHICKEN SOUP', 'Boil WATER');
    expect(result).toBe(result.toLowerCase());
  });

  it('collapses multiple spaces', () => {
    const result = buildSearchText('Recipe', 'a    b   c');
    expect(result).not.toMatch(/\s{2,}/);
  });

  // ── pasta keyword enrichment ──────────────────────────────────────────────

  it('adds "pasta" when title contains a pasta shape', () => {
    const result = buildSearchText('Spaghetti alla Puttanesca', 'some content');
    expect(result).toContain('pasta');
  });

  it('adds "pasta" when content contains a pasta shape', () => {
    const result = buildSearchText('My Recipe', 'Cook 200g of penne until al dente.');
    expect(result).toContain('pasta');
  });

  it('adds "pasta" for various pasta shapes', () => {
    const shapes = ['rigatoni', 'linguine', 'fettuccine', 'gnocchi', 'ravioli', 'lasagna'];
    for (const shape of shapes) {
      const result = buildSearchText(shape, 'some content');
      expect(result, `expected "pasta" for shape "${shape}"`).toContain('pasta');
    }
  });

  it('does not add "pasta" when no pasta shape is present', () => {
    const result = buildSearchText('Chicken Soup', 'Boil chicken with vegetables.');
    expect(result).not.toContain('pasta');
  });

  // ── seafood keyword enrichment ────────────────────────────────────────────

  it('adds "fish seafood" when content mentions a fish species', () => {
    const result = buildSearchText('Grilled Salmon', 'Season the salmon with lemon.');
    expect(result).toContain('fish');
    expect(result).toContain('seafood');
  });

  it('adds "fish seafood" for shellfish', () => {
    const result = buildSearchText('Shrimp Scampi', 'Sauté shrimp in butter.');
    expect(result).toContain('fish');
    expect(result).toContain('seafood');
  });

  // ── meat / poultry keyword enrichment ────────────────────────────────────

  it('adds "poultry" when content mentions chicken', () => {
    const result = buildSearchText('Roast Chicken', 'Roast the chicken at 200°C.');
    expect(result).toContain('poultry');
  });

  it('adds "meat" when content mentions beef', () => {
    const result = buildSearchText('Beef Stew', 'Brown the beef in a pan.');
    expect(result).toContain('meat');
  });

  // ── rice keyword enrichment ───────────────────────────────────────────────

  it('adds "rice" when content mentions risotto', () => {
    const result = buildSearchText('Risotto ai Funghi', 'Toast the arborio rice.');
    expect(result).toContain('rice');
  });

  // ── multiple enrichments ──────────────────────────────────────────────────

  it('adds multiple keywords when multiple categories are detected', () => {
    const result = buildSearchText('Chicken Pasta', 'Sauté chicken with penne in cream sauce.');
    expect(result).toContain('pasta');
    expect(result).toContain('poultry');
  });
});
