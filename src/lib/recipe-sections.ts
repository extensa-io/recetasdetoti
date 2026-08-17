/**
 * Section tracking for the markdown produced by the recipe AI pipeline.
 *
 * Recipes use English headers ("## Ingredients", "## Preparation Steps",
 * "## Notes"), but a recipe with components frequently groups them under
 * deeper sub-headings:
 *
 *   ## Ingredients
 *   ### For the fish
 *   - 2 whole red snappers
 *   ### For the mojo
 *   - 1 ripe avocado
 *
 * A sub-heading must NOT end the section it sits inside, otherwise every
 * grouped ingredient falls through to plain text and loses its checkbox.
 */

export type RecipeSection = 'ingredients' | 'steps' | null;

export interface SectionState {
  section: RecipeSection;
  /** Markdown depth of the heading that opened `section` (1 for `#`, 2 for `##`, …). */
  level: number;
}

export const INITIAL_SECTION_STATE: SectionState = { section: null, level: 0 };

const INGREDIENT_HEADING = /ingredient/i;
const STEP_HEADING = /step|instruction|direction|preparation|method/i;

/**
 * Resolve the section state after encountering a heading.
 *
 * A heading that names a section switches to it. Any other heading ends the
 * current section only if it is at the same depth or shallower — a deeper
 * heading is treated as a sub-group and keeps the section open.
 */
export function advanceSection(
  headingText: string,
  headingLevel: number,
  current: SectionState
): SectionState {
  if (INGREDIENT_HEADING.test(headingText)) {
    return { section: 'ingredients', level: headingLevel };
  }
  if (STEP_HEADING.test(headingText)) {
    return { section: 'steps', level: headingLevel };
  }
  if (current.section && headingLevel > current.level) {
    return current;
  }
  return { section: null, level: headingLevel };
}
