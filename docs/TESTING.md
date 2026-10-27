# Testing Guide

Tests use Vitest, `happy-dom`, and Testing Library. Run `npm test -- --run` for the current test-file and test counts; those counts are intentionally not duplicated here because they change as the suite evolves. Keep tests enabled unless there is a documented reason to skip or defer one.

## Running

```bash
npm test               # single run
npm run test:watch     # watch mode
npx vitest --ui        # Vitest UI
npm run test:coverage   # coverage + thresholds
```

From the repository root, `.githooks/pre-push` runs `npm run lint`, then the suite, then `npm run build`, and aborts the push if any of them fails. `npm install` wires the hook up via the `prepare` script. The configured pre-push hook is a local safeguard, not a hosted CI check; hooks can be bypassed.

## Layout

**All test files live in `/tests`, mirroring `/src`. Never inside `src/`.**

```
tests/
├── app/api/…            route handlers
├── components/recipes/  component behaviour
├── lib/                 pure utilities
└── server/              models, services
```

Imports use the `@/` alias, never relative paths out of `tests/`:

```ts
import { buildSearchText } from '@/lib/search-text';
```

Configuration is in `vitest.config.mts`. Note the `@vitejs/plugin-react` plugin:
`tsconfig.json` sets `jsx: preserve` for Next, so without it esbuild cannot parse
`.tsx` and any test importing a component fails at transform time.

## Conventions

Every file follows the same shape.

1. **Hoisted mock handles, then `vi.mock`, then the import under test.** Mock
   handles must be created with `vi.hoisted()` so they exist before the mocked
   module is evaluated.

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── hoisted mocks ──────────────────────────────────────────────────────────────

const mockSearchRecipesHybrid = vi.hoisted(() => vi.fn());

vi.mock('@/server/models/recipe.model', () => ({
  searchRecipesHybrid: mockSearchRecipesHybrid,
  getRecipeCollection: vi.fn().mockResolvedValue({ find: mockRecipeFind }),
}));

import { runSearch } from '@/server/services/search.service';
```

2. **Mock every external dependency**: MongoDB collections, `@/auth`, the
   Anthropic and Voyage clients, `next/navigation`. Tests never open a socket.
   A mocked module must export everything the code under test imports from it,
   including constants; a missing constant reads as `undefined` and fails in
   confusing ways far from the mock.

3. **Section banners** separate mocks, fixtures, helpers, and tests:
   `// ── fixtures ──────────`.

4. **Fixtures as module constants**, not inline literals:

```ts
const RECIPE_A = new ObjectId();
const hybridResults = [
  { _id: RECIPE_A, title: 'Pargo Rojo', slug: 'pargo_rojo', score: 0.9, strong: true },
];
```

5. **Small named helpers** for repeated interaction, especially in component
   tests:

```ts
const input = () => screen.getByRole('combobox');
const type = (value: string) => fireEvent.change(input(), { target: { value } });
const press = (key: string) => fireEvent.keyDown(input(), { key });
/** Wait past the 140ms suggest debounce. */
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 220)); });
```

6. **Query by role**, matching the accessibility contract the component claims
   (`getByRole('combobox')`, `getByRole('listbox')`, `getByRole('option')`).

7. **Reset between tests** with `beforeEach(() => vi.clearAllMocks())`, and use
   the module's own test seam where one exists (`__resetSearchCaches()` in
   `search.service.ts`) rather than reaching into module state.

8. **Name the bug, not the mechanism.** Where a test exists because something
   broke, say so in a comment: a reader needs to know that removing the
   assertion re-opens a real defect.

## Coverage

Measured on `src/lib/**` and `src/server/**` only. Next pages, components,
`src/auth.ts`, and type-only files are excluded from the thresholds.

| Metric | Threshold |
|---|---|
| statements | 80% |
| functions | 80% |
| lines | 80% |
| branches | 75% |

Component tests exist (`tests/components/recipes/SearchBar.test.tsx`) but do not
count toward coverage; they are there for behaviour that is hard to assert any
other way, such as the debounce, the stale-response sequence guard, and keyboard
navigation.

## What to test for a change

- **New route handler**: unauthenticated/unauthorized guard cases (401/403 as
  applicable), each validation branch, the rate-limit 429, the success envelope,
  and the error status.
- **New lib function**: happy path plus the edge cases the implementation
  actually handles. `search-params`, `search-text`, `embedding-text`, and
  `bilingual` all have exhaustive cases worth copying.
- **Search or relevance change**: unit tests are not enough. Run
  `npm run eval-search` before and after and report both numbers.
- **New component behaviour**: only where the behaviour is a rule (debounce,
  sequence guard, keyboard handling), not for rendering.

## Resources

- [Vitest](https://vitest.dev/)
- [Testing Library](https://testing-library.com/)
