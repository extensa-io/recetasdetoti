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

/**
 * Pull the ingredient bullet lines out of a recipe's markdown `content`.
 *
 * Recipes are formatted with English section headers (see the AI pipeline in
 * CONTEXT.md §4.2), so ingredients live as `- `/`* ` list items under a heading that
 * matches /ingredient/i. Sub-group headings such as "### For the fish" keep the
 * section open via `advanceSection`.
 *
 * Lives here rather than in ingredients.ts so that callers which only need the
 * markdown parsing (the embedding pipeline) do not pull in the Anthropic client.
 */
export function extractIngredientLines(content: string): string[] {
  const lines = content.split('\n');
  const out: string[] = [];
  let state = INITIAL_SECTION_STATE;

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (trimmed === '') continue;

    const heading = trimmed.match(/^(#{1,6})\s+(.+)/);
    if (heading) {
      state = advanceSection(heading[2], heading[1].length, state);
      continue;
    }

    if (state.section !== 'ingredients') continue;

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const item = trimmed.slice(2).trim();
      if (item) out.push(item);
    }
  }

  return out;
}
