import { defineConfig, globalIgnores } from 'eslint/config';
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';

// Flat config, required since Next 16 removed `next lint` and the `eslint` key in
// next.config.mjs. `npm run lint` is now `eslint .`, and because `next build` no
// longer lints at all, .githooks/pre-push is the only thing enforcing this.
export default defineConfig([
  globalIgnores([
    '.next/**',
    'coverage/**',
    'next-env.d.ts',
  ]),
  {
    extends: [...nextCoreWebVitals],
    rules: {
      // Downgraded from error, which is the eslint-config-next 16 default.
      //
      // This rule is new in the Next 16 config and fires on six pre-existing
      // components (SearchBar, RecipeList, RecipeContent, CookingHistory,
      // CookingSessionProvider, AdminUsersView). None of them is broken by
      // Next 16: the rule is a performance and correctness *smell* about
      // cascading renders, not an incompatibility.
      //
      // Left as a warning rather than fixed in the upgrade commit because the
      // fix is a real behavioural refactor of each effect, and five of the six
      // components have no test coverage at all (BACKLOG.md section 7). The one
      // that does, SearchBar, deliberately calls setState in an effect to keep
      // suggestions following typing rather than the seeded URL value; that
      // guard is load-bearing and regression-tested, so it is not to be
      // "cleaned up" without reading those tests first.
      //
      // Tracked in BACKLOG.md section 8. Restore to error once the effects are
      // refactored.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
]);
