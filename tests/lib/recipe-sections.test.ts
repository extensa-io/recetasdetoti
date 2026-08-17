import { describe, it, expect } from 'vitest';
import { advanceSection, INITIAL_SECTION_STATE } from '@/lib/recipe-sections';

describe('advanceSection', () => {
  it('opens the ingredients section', () => {
    expect(advanceSection('Ingredients', 2, INITIAL_SECTION_STATE)).toEqual({
      section: 'ingredients',
      level: 2,
    });
  });

  it('opens the steps section on any of its aliases', () => {
    for (const heading of ['Preparation Steps', 'Instructions', 'Directions', 'Method']) {
      expect(advanceSection(heading, 2, INITIAL_SECTION_STATE).section).toBe('steps');
    }
  });

  it('keeps the section open under a deeper sub-group heading', () => {
    const open = advanceSection('Ingredients', 2, INITIAL_SECTION_STATE);
    expect(advanceSection('For the fish', 3, open)).toEqual(open);
  });

  it('closes the section on a same-level unrelated heading', () => {
    const open = advanceSection('Ingredients', 2, INITIAL_SECTION_STATE);
    expect(advanceSection('Notes', 2, open).section).toBeNull();
  });

  it('closes the section on a shallower unrelated heading', () => {
    const open = advanceSection('Ingredients', 3, INITIAL_SECTION_STATE);
    expect(advanceSection('Notes', 1, open).section).toBeNull();
  });

  it('switches directly from ingredients to steps', () => {
    const open = advanceSection('Ingredients', 2, INITIAL_SECTION_STATE);
    expect(advanceSection('Preparation Steps', 2, open)).toEqual({ section: 'steps', level: 2 });
  });
});
