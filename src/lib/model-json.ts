/**
 * Parse a JSON object out of a model response.
 *
 * Asking for "ONLY a JSON object" is not a guarantee. Claude frequently wraps
 * the answer in a ```json fence, and is markedly more likely to do so when the
 * *input* contains markdown — which is exactly what happens when a recipe is
 * pasted into the create page as markdown.
 *
 * A bare `JSON.parse` therefore fails on well-formed answers. That is not a
 * theoretical risk: it is how `arroz_con_camarones_estilo_colombiano` came to be
 * stored as English. The validation call in `POST /api/recipes` fell into its
 * `catch`, defaulted the language to `'en'`, and so skipped translation and
 * bilingual generation for a wholly Spanish recipe.
 *
 * Returns `null` when nothing parses, so each caller decides whether that is
 * fatal. Never throws.
 */
export function parseModelJson<T = unknown>(raw: string): T | null {
  if (!raw) return null;

  const candidates: string[] = [];
  const trimmed = raw.trim();
  candidates.push(trimmed);

  // Strip a leading ```json / ``` fence and its closing counterpart.
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (unfenced !== trimmed) candidates.push(unfenced);

  // Last resort: the outermost {...} span, which survives surrounding prose
  // such as "Here is the JSON you asked for:".
  for (const source of [unfenced, trimmed]) {
    const start = source.indexOf('{');
    const end = source.lastIndexOf('}');
    if (start !== -1 && end > start) candidates.push(source.slice(start, end + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      // Guard against a bare string or number parsing "successfully": every
      // caller here expects an object.
      if (parsed && typeof parsed === 'object') return parsed as T;
    } catch {
      // try the next candidate
    }
  }

  return null;
}
