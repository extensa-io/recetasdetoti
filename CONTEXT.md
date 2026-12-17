# CONTEXT.md

Authoritative functional and architectural rulebook for **Las Recetas de Toti**.

This file describes the app as it is actually implemented, verified by reading the
source. It is not aspirational. Future code changes must conform to it. Code that
contradicts it is drift: flag it (and add it to section 9) rather than treating it
as a precedent to copy.

Companion document: `.specs/DESIGN.md` covers visual identity and UI implementation.

---

## 1. App Goals & Non-Goals

### What this is

A Google-authenticated recipe cookbook for family and friends, built around three things
the code invests most heavily in:

1. **Getting recipes in without typing them.** Admins can paste text, upload up
   to five images or a PDF, or give a URL; Claude extracts, validates, translates,
   formats, and classifies the result (`POST /api/recipes`,
   `/api/recipes/extract-from-image`, `/api/recipes/extract-from-url`).
2. **Finding a recipe you half-remember.** Hybrid lexical + vector retrieval
   fused with `$rankFusion`, then judged by Atlas's `$rerank` stage when available, with
   a calibrated threshold that lets the app say "no confident answer" instead of
   returning noise (`searchRecipesHybrid`, `src/server/models/recipe.model.ts`).
3. **Cooking from a foreign-language recipe.** Bilingual side-by-side rendering
   with per-step vocabulary (`BilingualRecipeContent`), plus per-user progress,
   cooking history, multi-recipe cooking sessions, and a consolidated shopping
   list.

Audience: anyone with a Google account can sign in and read, search, cook, and
share. One admin (bootstrapped by `npm run setup-admin`) curates content; admin
capability remains restricted.

### Non-goals (evidenced in code)

- **Google account required.** Anyone with a Google account can sign in and use
  the cookbook. There is no separate signup or approval flow. Admin capability
  remains restricted to explicitly bootstrapped admins.
- **No multi-tenancy.** There is no org/tenant/workspace field anywhere. Recipes
  are global; only progress, history, sessions, search logs, and recently-viewed
  are scoped by `userId`.
- **No ORM and no schema validator.** Raw MongoDB driver throughout; validation
  is hand-rolled per route handler. Zod, Mongoose, and Prisma are absent by
  choice.
- **No client state library and no form library.** `fetch` plus
  `useState`/`useEffect`, and one React 19 server action with `useFormStatus`.
  Zustand, TanStack Query, and React Hook Form are not dependencies.
- **No offline mode.** `public/sw.js` exists only to make the PWA installable for
  the Android TWA; it caches five static icons and deliberately never caches
  navigations, API responses, or authenticated content.
- **No image hosting or upload pipeline.** `imageUrl` exists on `IRecipe` but
  nothing writes it; uploaded images are sent to Claude for extraction and
  discarded. `next.config.mjs` allows exactly one remote host,
  `lh3.googleusercontent.com`, for Google avatars.
- **No ratings/reviews UX.** `rating` and `reviewCount` are persisted (the
  importer sets both to 0) and indexed, but no route or component writes them.
  Kept deliberately as a possible future feature; the unused *user* preference
  fields were removed.
- **No globally coordinated rate limiting.** `src/lib/rate-limit.ts` is an
  in-memory fixed-window limiter, per serverless instance, documented as best-effort.
- **Not a general recipe API.** `GET /api/search` is explicitly retained for
  `curl` and eval-harness parity; the app itself searches through the server
  action.

TBD, confirm with maintainer: whether multi-user recipe authorship (as opposed to
a single admin) is ever intended, and whether search analytics are meant to feed
anything beyond `npm run search-stats`.

---

## 2. Architecture & Module Map

### Shape

A single Next.js 16.4.3 App Router monolith deployed as Vercel serverless
functions in `iad1`, talking to one MongoDB Atlas database and optional external
APIs (Anthropic, Voyage via SDK, Atlas reranking, Brevo email). Internally it is
loosely layered:

```
route handler / server action / page   <- auth guard, validation, HTTP shape
        |
services (src/server/services)         <- orchestration, caching, business rules
        |
models (src/server/models)             <- collections, interfaces, aggregations
        |
raw mongodb driver (src/lib/mongodb.ts)
```

There is now exactly one data-access pattern. `src/server/repositories/` is gone:
the old `BaseRepository`/`RecipeRepository`/`RecipeService` stack was deleted with
the importer it existed for, and the progress functions moved into
`user-recipe-progress.model.ts`.

`export const dynamic = 'force-dynamic'` in the root layout disables static
generation globally, because every page depends on the session.

### Top-level map

| Path | Responsibility |
|---|---|
| `src/app/` | Routes: pages, API route handlers, one server action, `manifest.ts` |
| `src/app/api/` | All HTTP endpoints (section 6) |
| `src/app/actions/search.ts` | The only server action; the app's real search entry point |
| `src/components/` | All UI. Every component here is a Client Component |
| `src/lib/` | Shared, mostly pure utilities usable from client or server |
| `src/types/` | Ambient declarations only (`next-auth.d.ts` module augmentation) |
| `src/server/models/` | One file per collection: interface, `get*Collection()`, collection-specific aggregations |
| `src/server/services/` | `EmbeddingService`, `search.service`, `search-submit` |
| `src/auth.ts` | NextAuth v5 config: Google provider, Mongo adapter, database sessions, admin authorization |
| `scripts/` | Standalone `tsx` admin/maintenance/eval scripts (section 7) |
| `tests/` | Vitest suite, mirrors `src/`. Never put tests in `src/` |
| `assets/md/` | Markdown source corpus for the (now retired) bulk importer |
| `docs/` | Deployment, testing, Atlas Search, and Android TWA guides |
| `public/` | PWA icons, `sw.js` |

### Entry points

- **HTTP**: `src/app/**/page.tsx` (server components) and
  `src/app/api/**/route.ts`.
- **Server action**: `runSearchAction` in `src/app/actions/search.ts`, posted by
  `SearchBar`.
- **Auth**: `src/app/api/auth/[...nextauth]/route.ts` re-exports NextAuth
  handlers.
- **Scripts**: every file in `scripts/` is a `main()`-style CLI run under
  `tsx --env-file=.env`.
- **No workers, queues, or cron.** `vercel.json` declares no `crons`.

### Architectural decisions readable from the code

- **`$rankFusion` plus `$rerank` in one pipeline.** RRF scores by rank only, so a
  weak vector candidate list still contributes its full ranking and there is no
  way to express "none of these are good". The cross-encoder supplies that
  judgement, and `STRONG_MATCH_THRESHOLD` turns it into a UI decision.
- **A wide candidate pool.** `innerLimit = max(limit * 6, 60)`: a cross-encoder
  can only reorder what it is given, so over-fetching helps.
- **Two search paths on purpose.** `$rerank` is not available in the Atlas Local
  development stack, so a failure in the rerank branch is caught and the
  unreranked fusion result is returned with every hit marked `strong`. `reranked`
  in the response says which path ran. Rerank unavailability degrades relevance
  instead of taking search down.
- **Suggestions share nothing with search.** `suggestRecipes` is one `$search`
  autocomplete query: no embedding call, no fusion, no rerank, because it fires
  on keystrokes.
- **In-memory caches instead of a cache tier.** Query embeddings (5 min, 500
  entries) and full result sets (60 s, 200 entries) in module-level Maps in
  `search.service.ts`. Per-instance and best-effort; there is no Redis.
- **Search results are replayed, not re-run.** `rehydrateSearch` reconstructs a
  result list from the `searchlogs` document by `searchId` (max age 30 min,
  scoped by `userId`), so navigating back to a results URL costs no Voyage call.
- **Redirect-safety by construction.** `pickSearchContext` rebuilds the query
  string from an allowlist (`q`, `cuisine`, `difficulty`, `s`) rather than
  forwarding user input, which structurally prevents open redirects.
- **`redirect()` throws, so decisions are returned not performed.**
  `submitSearch()` returns a `SearchSubmission` union and the action alone
  redirects, keeping `redirect()` out of any `try`.
- **Prompt-carrying modules are split to avoid import-time crashes.**
  `src/lib/anthropic.ts` throws at import when `ANTHROPIC_API_KEY` is missing, so
  client-safe constants live in `src/lib/languages.ts` and
  `src/lib/recipe-sections.ts` instead.
- **Steps are excluded from embeddings.** `buildEmbeddingText` builds a compact
  recipe card; embedding preparation steps pulled every recipe toward a shared
  centroid and made ANN ranking near-arbitrary.

---

## 3. Data Models & Schemas

No ORM, no `$jsonSchema` validators. Interfaces in `src/server/models/*.model.ts`
are the only schema, enforced only by TypeScript at compile time plus per-route
manual checks. Indexes live in `scripts/ensure-indexes.ts` and
`scripts/create-atlas-indexes.ts`, not in the models.

### `recipes`: `IRecipe` (`recipe.model.ts`)

| Field | Type | Req | Notes |
|---|---|---|---|
| `_id` | ObjectId | auto | |
| `title` | string | yes | Title-cased by `POST /api/recipes`; original-language titles are intentional and never rewritten |
| `slug` | string | yes | snake_case, unique index; collisions append `_2`, `_3`, … |
| `content` | string | yes | **Invariant: English.** Violated by imported recipes (section 9) |
| `language` | `'en'\|'es'\|'it'\|'fr'\|'pt'` | no | |
| `originalContent` | string | no | Original-language body when translated |
| `bilingualData` | `BilingualData` | no | `{ingredients: {original, english}[], steps: {original, english, vocab: {word, translation}[]}[], vocabLegend: {word, translation}[] }` |
| `difficulty` | `'easy'\|'medium'\|'hard'` | no | `'Unknown'` from the model is coerced to `null` |
| `cuisine` | string | no | Free string; `src/lib/cuisines.ts` holds the 26-entry UI list |
| `category` | string[] | no | Written only by the deleted importer; nothing writes it now |
| `servings`, `prepTime`, `cookTime` | string \| null | no | Human strings, not numbers |
| `imageUrl` | string | no | **Never written. Dead** |
| `rating`, `reviewCount` | number | no | Written only as `0` by the importer; indexed; no UI |
| `embedding` | `{vector: number[], model: string, createdAt: Date}` | no | 1024 dims, `voyage-4-large`. Projected out of every response |
| `searchText` | string | no | Lexical counterpart built by `buildSearchText` |
| `source` | string | no | `'markdown_import'` for the bulk corpus |
| `createdBy` | ObjectId | no | → `users._id` |
| `createdAt`, `updatedAt` | Date | no | |

Indexes: `slug_index` (unique), legacy `text_search_index` (`title/content/searchText` text),
`cuisine_difficulty_index`, `created_at_index`, and `rating_index`.
Atlas: `recipe_search_index` (Search;
`title` carries both a `lucene.standard` string mapping and an `autocomplete`
edgeGram mapping with `minGrams: 2`, `maxGrams: 15`, and `foldDiacritics: true`,
which is why "champin" finds "Champiñones") and
`recipe_vector_index` (vectorSearch, cosine, `numDimensions = EMBEDDING_DIMENSIONS`).

### `users`: `IUser` (`user.model.ts`)

`email` (unique), `name`, `image`, `emailVerified`, plus:

- `authorization: {isApproved: boolean, isAdmin: boolean, approvedAt?, approvedBy?: ObjectId}`
  stores admin authorization plus legacy approval metadata. `isApproved` is not
  an access gate; admin status is checked by `requireAdmin()`.
- `searchPreferences: {autoSelectTopResult: boolean}` is the only preference with a UI.
- `recentlyViewed: {recipeId, viewedAt}[]` is **embedded, capped at 10**, maintained
  by one atomic update pipeline (`recordRecipeView`) that prepends, filters the
  duplicate, and `$slice`s. Embedded because it is read on every home-page render
  as a single band and is bounded by construction.
- NextAuth also owns `accounts`, `sessions`, `verification_tokens` via
  `MongoDBAdapter`.

The `preferences`, `savedRecipes`, `favoriteRecipes`, `mealPlans`, and
`shoppingLists` blocks were declared but never read or written, and have been
removed. Do not reintroduce a field here before something writes it.

### `user_recipe_progress`: `IUserRecipeProgress`

`{userId, recipeId, checkedIngredients: number[], checkedSteps: number[]}`, unique
on `(userId, recipeId)`. **Referenced, not embedded**, because it is written on
every checkbox toggle and read independently of the recipe body.

### `cooking_sessions`: `ICookingSession`

`{userId, recipeId, startedAt, updatedAt?}`, unique on `(userId, recipeId)`, plus
`(userId, startedAt desc)`. Upserted, so "start cooking" is idempotent.

### `cooking_history`: `ICookingHistory`

`{userId, recipeId, cookedAt, createdAt?}`, indexed
`(userId, recipeId, cookedAt desc)`. Append-only, one row per cooking event.
Referenced rather than embedded because it is unbounded over time.

### `searchlogs`: `ISearchLog`

`{userId?, query, searchType: 'text'|'vector'|'hybrid'|'ai', resultsCount, filters?, sessionId?, responseTime?, reranked?, strongCount?, results?: {recipeId, slug, position, score?, strong}[], clickedResults?: {recipeId, position, clickedAt}[]}`.
The full shown ranking is embedded so a log is a self-contained record of what the
user saw, which is what makes both `search-stats` and `rehydrateSearch` possible.
Indexed on `userId`, `query`, `createdAt desc`, `(query, createdAt desc)`.

### Validation actually enforced

At the model layer: nothing. In route handlers:

- Recipe text: required string, length ≥ 50, non-empty first line.
- Progress arrays: `isIndexArray` requires an array, ≤ `MAX_PROGRESS_ITEMS` (500), every
  element an integer in `[0, 10000)`.
- Chat message: string, ≤ `MAX_MESSAGE_LENGTH` (2000).
- Images: ≤ 5, mediaType in jpeg/png/gif/webp; PDF must be `application/pdf`.
- URLs: `assertPublicUrl()` SSRF guard, then `safeFetch` with 15 s timeout, 5
  redirects, each hop revalidated.
- Search input: `parseSearchQuery` strips control characters and caps `q` at 200,
  filters at 60, `limit` at 100 (default 10), `s` only if 24-hex.
- Email share: regex `^[^\s@]+@[^\s@]+\.[^\s@]+$`, same-origin recipe URL,
  HTML-escaped interpolation.
- Embedding length is checked against `EMBEDDING_DIMENSIONS` on every generate.
- Cooking history accepts an optional `{localDate, tzOffsetMinutes}`: date must
  match `YYYY-MM-DD` and the offset must be an integer within ±14 hours.
- Request bodies go through `readJsonBody()`, which 400s a malformed or
  non-object body rather than letting it become a 500.

### Known schema inconsistencies / dead fields

`imageUrl` (never written), `category` (written only by the retired importer), and
`rating`/`reviewCount` (written only as `0` by that importer, and indexed by
`rating_index`, but with no UI). All four are retained deliberately: ratings and
recipe photos are plausible features.

The phantom fields are gone: `tags` (indexed but not on the interface), `viewCount`
(incremented by the former `RecipeRepository.incrementViewCount`), and `totalTime`
(sorted on by the former `RecipeService`) were all removed along with the code
that referenced them.

---

## 4. Business Rules & Workflows

### 4.1 Sign-in and authorization (`src/auth.ts`)

1. Google OAuth only; `MongoDBAdapter`; session strategy `'database'`.
2. `signIn` callback: require a Google account with an email. No approval is
   required; new and existing Google users receive sessions.
3. `session` callback mirrors `user.id` and admin authorization onto the session.
   The legacy `isApproved` session field is always true for compatibility and is
   not an access-control decision.
4. Every cookbook API route requires authentication through the historically
   named `requireApproved()` helper; that helper now checks only for a session
   with an email. Admin routes still require `requireAdmin()`.
5. Admin capability remains restricted to users explicitly configured with
   `isAdmin` (bootstrap with `npm run setup-admin`). It is never editable over
   HTTP. The former approval PATCH endpoint returns 410.

### 4.2 Recipe creation (`POST /api/recipes`)

Admin only, rate limited to 30/hour per user. Up to five Claude
`claude-sonnet-5-5` calls plus one Voyage call:

1. **Validate and detect language** (`max_tokens: 500`) → `{shouldRejectTitle, isRecipe, language, reason}`. Unparseable output falls back to `{shouldRejectTitle: false, isRecipe: true, language: 'en'}`. A rejected title or non-recipe returns 400.
2. **Translate + bilingual, in parallel** when `language ∈ BILINGUAL_LANGUAGES` (`it`, `fr`, `pt`, `es`), via `Promise.allSettled`. A bilingual failure is a **hard 500**: the app refuses to store a bilingual-language recipe without bilingual data. Other non-English languages are translated only.
3. **Format** to the fixed `RECIPE_TEMPLATE` markdown (English headings: Ingredients, Preparation Steps, Notes), `max_tokens: 4000`; a leading `# Title` is stripped.
4. **Extract metadata** (`max_tokens: 1000`); `'Unknown'` becomes `null`.
5. **Embed and index**: `generateRecipeEmbedding()` builds the recipe card internally; `buildSearchText()` populates `searchText`.
6. Insert with a slug-collision retry loop keyed on duplicate-key `11000` on `slug`, capped at `MAX_SLUG_ATTEMPTS`.

### 4.3 Extraction helpers

- **Images/PDF** (`extract-from-image`, admin, 30/hour): images and PDFs are mutually exclusive; ≤ 5 images. Files travel base64 in one JSON body, and Vercel rejects function bodies over 4.5 MB with a **plain-text** 413 before the handler runs, so the combined raw file size is capped at ~3.3 MB (`MAX_UPLOAD_BYTES` in `src/lib/upload-limits.ts`), not Anthropic's 32 MB PDF limit. The form checks it before sending; the route returns a JSON 413 for oversized payloads so `next dev` (no body limit) matches production; client fetches parse with `readJsonResponse()` (`src/lib/read-json-response.ts`) so non-JSON platform errors surface as readable messages. Larger files would need direct-to-storage uploads (e.g. Vercel Blob). Claude Vision returns text, or an `ERROR:`-prefixed string that the route surfaces as a **400 carrying the model's own message**.
- **URL** (`extract-from-url`, admin, 30/hour): `assertPublicUrl` → `safeFetch` → `stripHtmlToText` (drops script/style/nav/footer/header/aside, decodes six entities, caps at 100 000 chars) → Claude. Upstream non-2xx maps to a 400 with per-status copy.

### 4.4 Update and delete

- `PUT /api/recipes/[slug]`: copies across only `EDITABLE_FIELDS` (the seven fields the edit form owns) and ignores everything else in the body, so derived fields like `embedding` and `language` cannot be written directly. Re-embeds only when a card-relevant field changed (`title`, `content`, `cuisine`, `difficulty`, `servings`, `prepTime`, `cookTime`). An embedding failure is swallowed and the update proceeds, so a Voyage outage cannot block an edit.
- `DELETE /api/recipes/[slug]`: deletes `user_recipe_progress`, `cooking_sessions`, and `cooking_history` rows for the recipe, then the recipe.
- `POST /api/recipes/[slug]/bilingual`: regenerates `bilingualData`, the embedding, **and** `searchText` together, because all three consume the original-language ingredient names. Rate limited to 30/hour.

### 4.5 Search (the real path)

`SearchBar` posts to the `runSearchAction` server action:

1. `approvedUser()`; unauthenticated users redirect to `/`; authenticated users continue.
2. `parseSearchQuery` sanitizes and caps input.
3. `submitSearch()`: rate limit `search:{userId}` 30/min → `runSearch()` → always `logSearch()` with the full ranking → decide.
4. `runSearch()`: throws `not-configured` without `VOYAGE_API_KEY`; checks the 60 s result cache; embeds the query (5 min cache); calls `searchRecipesHybrid`.
5. `searchRecipesHybrid`: `$rankFusion` over a `$vectorSearch` pipeline and a `$search` pipeline (fuzzy `maxEdits: 1` on `title/content/searchText` plus a wildcard `term*` clause on `searchText`), weights `0.5/0.5`; then `$set` `searchText` to `''` if missing (required, `$rerank` errors on a missing path), `$rerank` with `rerank-2.5` on `['title', 'searchText']`, then `score: {$meta: 'score'}`. `numCandidates` is `min(innerLimit * 10, 1000)`; the cap keeps a wide pool from turning into an unbounded ANN scan.
6. Results split at `STRONG_MATCH_THRESHOLD = 0.55`. Strong → `results`; the rest → `weakResults`, rendered as "Possibly related" at reduced opacity. The value is calibrated on this corpus, not picked: irrelevant results score 0.42–0.48, genuine matches 0.59+, and a query with no answer in the collection tops out near 0.44, so nothing clears the bar. Re-measure before moving it.
7. **Auto-select**: if `searchPreferences.autoSelectTopResult` is true **and** `reranked === true` **and** the top hit is strong, the action redirects straight to the recipe and logs a position-1 click server-side. It never fires on the unreranked fallback, where scores are not threshold-comparable.
8. Any rerank error is caught: the unreranked fusion list is returned with every hit `strong: true` and `reranked: false`.
9. Errors are classified by `classifySearchError` into `not-configured`, `atlas-unsupported`, or `index-missing`, surfaced as a 503 or as a message on the results page rather than a thrown error, so navigation is never broken.

### 4.6 Suggestions

`GET /api/search/suggest`, 120/min: minimum 2 characters, one `$search`
`compound.should` of an exact-prefix `autocomplete` boosted 5x plus a
`fuzzy maxEdits: 1` fallback. The boost is what makes it useful: a single fuzzy
clause treats a one-edit match as well as an exact prefix, which ranked "Chicken
Parm" above "Pargo Rojo" for "parg" and "Crab Cakes" above "Spaghetti Carbonara"
for "carb". Never writes a search log, because logging prefixes
would bury real queries under "p", "pa", "par". Any error, and any rate-limit hit,
returns **200 with an empty list** so the dropdown never renders an error
mid-typing.

Client rules in `SearchBar.tsx`: 140 ms debounce, minimum 2 characters, a sequence
guard so a slow response for "par" cannot overwrite newer results for "pargo",
arrow-key navigation with `aria-activedescendant`, Escape to dismiss, and
`onMouseDown` rather than `onClick` because the outside-click handler closes the
dropdown before a click would fire.

### 4.7 Click attribution

Clicking a result posts to `/api/search/click` with
`fetch(..., {keepalive: true})`, since the browser would otherwise cancel the
request during navigation. `recordSearchClick` is scoped by `userId`, so one user
cannot append to another's log. Both `logSearch` and `recordSearchClick` never
throw: analytics must never fail a search.

### 4.8 Cooking

- **Session**: `POST /api/cooking-session` upserts `(userId, recipeId)`. `GET` aggregates `$match → $sort startedAt desc → $lookup recipes → $unwind → $project`; `$unwind` silently drops sessions whose recipe was deleted. `DELETE` removes one by `?slug=` or all.
- **Shopping list**: `GET /api/cooking-session/ingredients` (20/min) pulls each session recipe's content, runs `extractIngredientLines`, and makes one Claude call to merge duplicates into `{amount, item}` entries. `recipeCount` counts only recipes that contributed ≥ 1 ingredient.
- **Progress**: persisted per user per recipe for monolingual recipes. In the bilingual view progress is local-only and not persisted.
- **History**: `POST` is idempotent per calendar day. The client sends its own `localDate` and `tzOffsetMinutes` so "today" is the cook's day; without them the route falls back to the server's local day. A same-day repeat returns 200 `'Already recorded today'`.

### 4.9 Sharing

`POST /api/share/email` (10/hour): requires `BREVO_API_KEY` or returns 500;
validates the address; requires the recipe URL to match `APP_ORIGIN`
(`NEXT_PUBLIC_API_URL || NEXTAUTH_URL`, trailing slash stripped) and refuses to
send at all when that is unconfigured; HTML-escapes title, description, and URL
before interpolating them into the HTML part. The sender falls back to
`recetas@extensa.io`, which is the address verified in Brevo; an unverified
sender is rejected upstream. WhatsApp and copy-link are pure client-side, in
`RecipeMenu`.

### 4.10 Language-integrity guards (POST /api/recipes)

Two guards exist because a wrong `'en'` verdict is uniquely damaging: it skips
translation and bilingual generation and stores foreign text in `content`, and
the defect only surfaces later as a monolingual render and unfindable foreign
search terms.

1. **`parseModelJson()`** (`src/lib/model-json.ts`) parses every model JSON reply.
   Claude often wraps JSON in a ```json fence, especially when the *input* is
   markdown, and a bare `JSON.parse` throws on those. The validation call
   previously caught that and defaulted to `{ isRecipe: true, language: 'en' }`,
   which is how one wholly Spanish recipe was stored as English. Validation now
   **fails closed** with a 502; metadata still degrades to nulls, which is benign.
2. **`reconcileDetectedLanguage()`** (`src/lib/bilingual.ts`) cross-checks an
   `'en'` verdict against the marker heuristic and overrides it at
   `MIN_MARKER_HITS` distinct markers. The asymmetry is deliberate: markers may
   override `'en'`, never the reverse, since AI detection stays authoritative
   wherever content gets rewritten.

**Auditing the invariant.** The heuristic is free (pure string matching), so the
corpus can be checked without spending API calls: score every `language: 'en'`
recipe with `languageMarkerScores()` and inspect anything with 2+ hits. One hit is
almost always an English recipe carrying a foreign ingredient name (`judiones`,
`Provolone`). `npm run repair-languages -- --dry-run` does the same with Claude
adjudication and writes nothing.

### 4.11 Error-handling patterns in force

- Guards return `{ok: false, status, error}`; handlers translate that into HTTP.
- Analytics writes swallow errors and return `null`/`false`.
- Embedding failures on update paths are swallowed; on create they are not.
- Search failures degrade to a rendered message, never an exception through a
  page.
- Suggestion failures degrade to an empty list.
- AI "I cannot do this" output (`ERROR:` prefix) becomes a 400, not a 500.

---

## 5. Coding Conventions & Tech Stack

### Stack

Versions below combine declared ranges from `package.json` with the lockfile-resolved versions in this checkout; check `package-lock.json`/`npm ls` after dependency changes. Next.js 16.4.3 (App Router, Turbopack), React 19.2.8, TypeScript `^5.7.2` (resolved 5.9.3; `strict: true`, `noEmit`), MongoDB driver `^7.6.0`, NextAuth `^5.0.0-beta.30` (resolved beta.32) with `@auth/mongodb-adapter` `^3.8.0` (resolved 3.11.3), `@anthropic-ai/sdk` `^1.22.0` (sends `anthropic-version: 2026-10-21`), `voyageai` `^0.4.0`, Tailwind `^3.4.17` + PostCSS/autoprefixer, CSS Modules. Node 22 (`.nvmrc`, Dockerfile; Next 16 requires >= 20.9). Vitest `^4.1.12` + happy-dom `^21.0.4` + Testing Library + MSW + mongodb-memory-server. ESLint 9 with flat config (`eslint.config.mjs`) extending `eslint-config-next` 16.4.3/core-web-vitals.

Dependency security: run `npm audit` after dependency updates, keep the lockfile patched, and require a clean audit before release. The current dependency tree audits clean.

Three dependency facts that are load-bearing and non-obvious:

- **The adapter's MongoDB peer is pinned to the root driver** through the
  `overrides` block in `package.json`; preserve that override when updating
  dependencies and validate a clean `npm ci` install.
- **`next build` does not lint.** ESLint runs separately through `npm run lint`;
  `.githooks/pre-push` runs lint, tests, and build locally. This hook is not a
  hosted CI check and can be bypassed. `react-hooks/set-state-in-effect` is
  deliberately downgraded to a warning; see `eslint.config.mjs` for why.
- **ESLint is pinned to major 9** by the current Next ESLint config dependency
  constraints. Recheck peer compatibility before upgrading ESLint or Next.

Models are pinned in code, not env: `claude-sonnet-5-5` for every Claude call
(`src/lib/claude-model.ts`: every request spreads `claudeRequest(effort)`, which
sets the model, `thinking: { type: 'between_tools' }` (no up-front thinking) and an
explicit `output_config.effort`; responses are read with `messageText()`, which
skips `thinking` blocks and returns '' on `stop_reason: 'refusal'`. Never send
`temperature`/`top_p`/`top_k`, assistant prefill, or forced `tool_choice`; the
API rejects them),
`voyage-4-large` / 1024 dims (`EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS` in
`embedding.service.ts` are the single source of truth), `rerank-2.5` for
`$rerank`.

### Conventions actually followed

- **Path aliases only.** `@/...` everywhere, including in tests. No relative
  cross-directory imports.
- **Response envelope.** `{success: true, data}` / `{success: false, error}`, with
  `ok()`/`fail()` helpers in `src/lib/api-guard.ts`.
- **Guard first.** Every handler starts with `requireApproved()` or
  `requireAdmin()`, then rate limiting, then validation, then work.
- **Next App Router async params.** `const { slug } = await context.params;`
  `searchParams` is awaited in pages.
- **Slugs** are snake_case with `_`, generated by `generateSlug` (NFD accent
  strip), with collision suffixes `_2`, `_3`, …
- **Never return embedding vectors.** Every read path projects out
  `embedding.vector`; hot slug lookups project `_id` only.
- **One collection per model file**, exposing `get<Name>Collection()` plus the
  aggregations that belong to that collection.
- **Constants are exported and named**, not inlined:
  `STRONG_MATCH_THRESHOLD`, `EMBEDDING_DIMENSIONS`, `MAX_PROGRESS_ITEMS`,
  `MAX_QUERY_LENGTH`, `RECENTLY_VIEWED_LIMIT`, `REHYDRATE_MAX_AGE_MS`, and so on.
- **Comments explain why, at length.** The codebase's strongest convention:
  non-obvious decisions carry a paragraph naming the bug they prevent (`$meta:
  'score'` vs `'searchScore'`, `onMouseDown` vs `onClick`, `redirect()` outside
  `try`, steps excluded from embeddings). Preserve this.
- **Session shape comes from module augmentation**, not casts:
  `src/types/next-auth.d.ts` declares `session.user.id` and
  `session.user.authorization`.
- **Tests**: `tests/` mirrors `src/`, never inside `src/`. `vi.hoisted()` for
  mock handles, `vi.mock()` for every external dependency, section banners
  (`// ── hoisted mocks ──`), fixtures as module constants, and small helpers
  (`type()`, `press()`, `settle()`) in component tests. Coverage is measured only
  on `src/lib/**` and `src/server/**`, thresholds 80/80/80 statements/functions/
  lines and 75 branches. A `.githooks/pre-push` hook runs lint, the suite,
  then the build.

### Inconsistencies to resolve, not to copy

1. **Envelope violations.** `/api/health` returns an unwrapped object (a
   deliberate probe format), and `POST /api/search/click` returns a bare
   `{success: true}` (deliberate: the client sends it with `keepalive` and never
   reads the body). Everything else now uses the envelope.
2. **`ok()`/`fail()` are used by only some routes**; the rest hand-roll
   `NextResponse.json` with the same shape. Some legacy routes also call
   `request.json()` directly instead of `readJsonBody()`; new handlers must not.
3. **`search/suggest` returns 200 rather than 429 when rate limited.** This is
   intentional, so the dropdown never renders an error mid-typing, but it does
   mean the limit is invisible to a caller.
4. **Three styling systems** (CSS Modules, Tailwind utilities, inline styles) and
   two color palettes. See `.specs/DESIGN.md`.

---

## 6. API / Endpoint Inventory

All under `src/app/api/`. Everything except `/api/health` and the NextAuth
handler requires an authenticated Google session. The Google provider callback
requires an email but does not enforce an email-domain allowlist. Auth column:
**Any** =
`requireApproved()` (historical helper name; authentication only), **Admin** =
`requireAdmin()`. Rate limits are per user, in memory, per instance.

| Method | Path | Auth | Limit | Request | Success payload |
|---|---|---|---|---|---|
| GET | `/api/health` | none | – | – | Unwrapped `{status, timestamp, service, version}` |
| GET/POST | `/api/auth/[...nextauth]` | – | – | – | NextAuth handlers |
| GET | `/api/recipes` | Any | – | – | `RecipeListItem[]` (`_id, slug, title, difficulty?, cuisine?, language?`), title-sorted |
| POST | `/api/recipes` | Admin | 30/h | `{recipeText}` (≥ 50 chars) | `{id, slug, title}` |
| GET | `/api/recipes/[slug]` | Any | – | – | Full recipe, `embedding.vector` projected out |
| PUT | `/api/recipes/[slug]` | Admin | 60/h | Allowlisted editable fields, requiring `title` + `content` | Updated recipe |
| DELETE | `/api/recipes/[slug]` | Admin | – | – | `{slug, title, message}` |
| POST | `/api/recipes/[slug]/bilingual` | Admin | 30/h | – | `{bilingualData}` |
| GET | `/api/recipes/[slug]/cooking-history` | Any | – | – | `{lastCooked, totalCount, history: [{id, cookedAt}]}` |
| POST | `/api/recipes/[slug]/cooking-history` | Any | – | – | Recorded, or `'Already recorded today'` |
| DELETE | `/api/recipes/[slug]/cooking-history` | Any | – | – | `{deletedCount}` |
| GET | `/api/recipes/[slug]/progress` | Any | – | – | `{checkedIngredients, checkedSteps}` |
| POST | `/api/recipes/[slug]/progress` | Any | – | `{checkedIngredients: number[], checkedSteps: number[]}` | Saved progress |
| DELETE | `/api/recipes/[slug]/progress` | Any | – | – | `{deleted: boolean}` |
| POST | `/api/recipes/extract-from-image` | Admin | 30/h | `{images?: [{data, mediaType}] (≤5)}` xor `{pdf: {data, mediaType}}`; ≤ ~3.3 MB raw combined, else 413 | `{extractedText, imageCount, source}` |
| POST | `/api/recipes/extract-from-url` | Admin | 30/h | `{url}` | `{extractedText, sourceUrl, sourceDomain}` |
| GET | `/api/search` | Any | 30/min | `?q=&cuisine=&difficulty=&limit=` | `{results, weakResults, reranked, query, searchId, filters, pagination}` |
| POST | `/api/search/click` | Any | – | `{searchId, recipeId, position}` | `{success: true}` |
| GET | `/api/search/suggest` | Any | 120/min | `?q=&limit=` (≤ 20, default 8) | `{suggestions: [{_id, slug, title, cuisine}]}` |
| GET | `/api/user/search-preferences` | Any | – | – | `{autoSelectTopResult}` |
| POST | `/api/user/search-preferences` | Any | – | `{autoSelectTopResult: boolean}` | Saved preferences |
| GET | `/api/admin/users` | Admin | – | – | Registered Google accounts, newest first, each `{id, email, name, image, isApproved, isAdmin, approvedAt, createdAt, isSelf}` (`isApproved` is legacy and always true) |
| PATCH | `/api/admin/users/[id]` | Admin | – | – | 410; user approval has been retired |
| GET | `/api/cooking-session` | Any | – | – | `[{recipeId, slug, title, cuisine, difficulty, startedAt}]` |
| POST | `/api/cooking-session` | Any | – | `{slug}` | `{message}` |
| DELETE | `/api/cooking-session` | Any | – | `?slug=` optional | `{deletedCount}` |
| GET | `/api/cooking-session/ingredients` | Any | 20/min | – | `{ingredients: [{amount, item}], recipeCount}` |
| POST | `/api/ai/chat` | Any | 20/min | `{message (≤ 2000), includeContext = true}` | `{response, contextUsed}` |
| POST | `/api/share/email` | Any | 10/h | `{to, recipeTitle, recipeDescription?, recipeUrl}` | `{message, messageId}` |

Status codes in use: 400 validation (including AI refusals and upstream fetch
failures), 401 unauthenticated, 403 not admin, 404 missing recipe
or user or search log, 410 retired endpoint, 429 rate limited, 500 unexpected, 503 search unavailable
(`not-configured`, `atlas-unsupported`, `index-missing`).

**Internal vs external.** Everything is internal to the app's own UI. Two
exceptions by intent: `/api/health` is a public status probe, and `GET /api/search`
is kept as a `curl`/eval surface even though the UI now searches through the
server action.

**Non-HTTP entry point.** `runSearchAction(formData)` in
`src/app/actions/search.ts` is the app's real search path and must stay thin:
gate, parse, `submitSearch()`, branch on the returned union, redirect.

---

## 7. App-Specific Additions

Added because each is structural, has no home in the sections above, and is
load-bearing for correctness.

### 7.1 CLI inventory (`scripts/`; standalone scripts use `tsx --env-file=.env`)

| Command | Script | Purpose |
|---|---|---|
| `npm run setup-admin` | `setup-admin.ts` | Grant admin to the hardcoded bootstrap account; legacy approval fields are also written |
| – | `list-users.ts` | Legacy listing/filter by approval metadata; default view only shows records flagged unapproved, though approval no longer gates access |
| – | `manage-users.ts --approve/--revoke/--delete a@b.com,…` | Legacy approval metadata plus account deletion; approval/revoke flags no longer affect access; delete cascades to `accounts` and `sessions` |
| – | `ensure-indexes.ts` | Classic MongoDB indexes for app and NextAuth collections |
| – | `create-atlas-indexes.ts` | Atlas Search + Vector indexes; **updates** `recipe_search_index` in place when it exists, because skipping meant a later-added mapping never took effect |
| – | `backfill-search-text.ts` | Populate missing `searchText` |
| `npm run reembed-recipes [-- --dry-run]` | `reembed-recipes.ts` | Re-embed all recipes, then rebuild the vector index |
| `npm run repair-languages [-- --dry-run]` | `repair-recipe-languages.ts` | Legacy repair of the `content`/`originalContent` invariant. Backs up `recipes` to a timestamped collection and aborts on a count mismatch; idempotent; per-recipe error isolation; language decided by Claude, not the heuristic; **titles are never touched** |
| `npm run eval-search [-- --baseline\|--verbose]` | `eval-search.ts` | Labelled query set; Recall@5/@10, MRR, NDCG@10, false-strong, missed-strong |
| `npm run search-stats [-- --days N]` | `search-stats.ts` | CTR, mean position, "no confident answer", "clicked a weak result", top queries |
| `npm run clear-recipes` | `clear-recipes.ts` | Delete all recipes |
| – | `migrate-cluster.ts` | Copy 8 collections from `MONGODB_URI` to `MONGODB_URI_2` in 500-document batches |

**Relevance rule:** never tune the embedding card, fusion weights, the reranker,
or `STRONG_MATCH_THRESHOLD` by feel. Run `eval-search` before and after. Treat
`forbidden` and `no-answer` labels as hard gates and `false-strong` as soft
signal; prefer real usage from `search-stats`.

### 7.2 Third-party integration behavior

- **Anthropic**: `claude-sonnet-5-5` for validation, translation, bilingual data,
  formatting, metadata, image/PDF/URL extraction, ingredient consolidation, and
  chat. `src/lib/anthropic.ts` throws at import without a key.
- **Voyage**: `voyage-4-large`, 1024 dims, `inputType` `document` vs `query`;
  batch cap 128 texts; content truncated to 32 000 chars.
- **Atlas `$rerank`**: Feature availability is managed by MongoDB and can vary
  by deployment/version. The code catches rerank-stage errors and falls back to
  unreranked fusion. Atlas Local does not provide production parity; evaluate on
  the production-like Atlas environment. Atlas supplies the rerank model, so this
  stage does not use the app's direct Voyage key.
- **Brevo**: `POST https://api.brevo.com/v3/smtp/email`, sender from
  `BREVO_SENDER_EMAIL`/`BREVO_SENDER_NAME`, defaulting to the Brevo-verified
  `recetas@extensa.io`. Optional; absence disables sharing by email only.
- **Google OAuth**: the only identity provider.

### 7.3 Environment and deployment config

Required for the corresponding deployed features: `MONGODB_URI`,
`MONGODB_DATABASE`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`NEXTAUTH_SECRET`, `ANTHROPIC_API_KEY` for AI routes, and `VOYAGE_API_KEY` for search and
embedding work. `NEXTAUTH_URL` should be set to the canonical application URL;
email sharing uses `NEXT_PUBLIC_API_URL` or falls back to `NEXTAUTH_URL`. Optional:
`BREVO_API_KEY` (email sharing), `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`, and
`MONGODB_URI_2` (migration only). `NODE_ENV`, `API_PORT`, `API_HOST`,
`RATE_LIMIT_TTL`, and `RATE_LIMIT_MAX` are not read as application settings.

Deploy: Vercel, `iad1`, framework `nextjs`, no crons
(`vercel.json`). Local: `docker-compose` runs `mongodb/mongodb-atlas-local`
(27017), the dev server (3000), and mongo-express (8081). The Dockerfile has
`deps`/`builder`/`development`/`production` targets; compose uses `development`
and passes Google OAuth, `NEXTAUTH_SECRET`, and Anthropic variables but not
`VOYAGE_API_KEY` or Brevo settings. Mongo pool: `maxPoolSize: 10`, `minPoolSize: 0`, `maxIdleTimeMS: 30 000`,
`serverSelectionTimeoutMS: 10 000`, with the client promise cached on `global` in
dev.

### 7.4 PWA / Android TWA contract

`src/app/manifest.ts` (relative `start_url`/`scope`, `display: standalone`),
`public/sw.js` (icons only, never navigations or API responses),
`ServiceWorkerRegistrar` (production only), and
`public/.well-known/assetlinks.json` for package `com.recetasdetoti.app`. The APK
is a TWA wrapping the live site, built outside the repo with Bubblewrap; ordinary
web content and feature changes ship by deploying. Changes to wrapper
configuration, package identity, signing key, or installed wrapper assets require
a rebuilt and redistributed APK. Because it is real Chrome rather than a WebView,
Google OAuth works and the file input opens the native camera.

### 7.5 Search-submission state machine

`submitSearch()` returns exactly one of `browse` (empty query), `results`,
`recipe` (auto-select fired), `rate-limited`, or `unavailable{code}`. The action
maps these to `/`, `buildResultsHref(ctx)`, `buildRecipeHref(slug, ctx)`,
`…&limited=1`, and `…&unavailable=<code>`. Adding a submission outcome means
extending both the union and the action's switch.

---

## 8. Rules for Future Changes

1. **All UI must conform to `.specs/DESIGN.md`.** Do not introduce a fourth
   styling system or a third palette.
2. **Every new API route starts with `requireApproved()` or `requireAdmin()`**
   from `src/lib/api-guard.ts`, before any other work. `requireApproved()` is a
   historical name and now requires only authentication; never trust the
   `signIn` callback alone.
3. **Every new route uses the `{success, data|error}` envelope via `ok()`/`fail()`.**
   The only sanctioned exceptions are `/api/health` (a probe format) and
   `POST /api/search/click` (fire-and-forget; the client never reads the body).
   Put any human-readable `message` inside `data`, not beside it.
4. **Read request bodies with `readJsonBody()`** from `src/lib/api-guard.ts`,
   which returns a 400 for a malformed or non-object body. Never call
   `request.json()` directly in a handler.
5. **Any route that calls Anthropic, Voyage, or Brevo must be rate limited** with
   `rateLimit()` under a `purpose:userId` key.
6. **Validate every field in the handler**, using named exported constants for
   limits. Write request data through a field **allowlist**, never a blocklist:
   see `EDITABLE_FIELDS` in `PUT /api/recipes/[slug]`. No route may `$set` a
   request body wholesale.
7. **Never return `embedding.vector`.** Project it out, or project only the
   fields you need.
8. **New collections get an interface plus a `get*Collection()` factory** in
   `src/server/models/`, and their indexes added to `scripts/ensure-indexes.ts` in
   the same change.
9. **All data access goes through `src/server/models/`.** One collection per
   file: the interface, a `get*Collection()` factory, and the queries that belong
   to that collection as exported functions. Do not reintroduce a repository or
   service layer over the driver.
10. **Slugs stay snake_case** via `generateSlug`, with `_N` collision suffixes.
11. **Anything that changes the embedding card, the model, or the dimension**
    requires `npm run reembed-recipes` and a vector-index rebuild in the same
    change, and `EMBEDDING_DIMENSIONS` must equal `numDimensions` on
    `recipe_vector_index`.
12. **`buildSearchText()` and `generateRecipeEmbedding()` must always receive
    `originalContent` and `bilingualData` where available.** Omitting them
    silently breaks foreign-language queries.
13. **Never tune relevance by feel.** Run `npm run eval-search` before and after,
    and report both numbers.
14. **Read rerank scores with `{$meta: 'score'}`**, never `'searchScore'`, which
    is only valid directly after `$search` and silently yields nothing after
    `$rankFusion`.
15. **The suggest path must stay cheap**: no embeddings, no `$rankFusion`, no
    `$rerank`, no search logging, and errors degrade to an empty list.
16. **Any code path that can fail on Atlas Local must degrade, not throw.**
    `$rerank` failure falls back to unreranked fusion; keep that property.
17. **Update a subdocument field by dot path** (`'searchPreferences.autoSelectTopResult'`),
    never by replacing the whole subdocument.
18. **Every collision-retry loop needs a cap.** Slug loops use
    `MAX_SLUG_ATTEMPTS` from `src/lib/slug.ts`.
19. **Analytics must never fail a user action.** `logSearch` and
    `recordSearchClick` never throw; keep them that way.
20. **`BILINGUAL_LANGUAGES` in `src/lib/languages.ts` is the single source of
    truth.** Adding a language means updating the markers, `LANGUAGE_UI`, and all
    user-facing copy that enumerates languages.
21. **When editing `LANGUAGE_MARKERS`**: no marker may collide with an English
    word, no marker may appear in two languages, and titles are never scored.
    Anything that *rewrites* content must use `detectLanguageWithAI`, not the
    heuristic.
22. **Never add code to compensate for bad source data.** Fix the data with a
    backed-up, idempotent, dry-runnable script in `scripts/`, following
    `repair-recipe-languages.ts`. Original-language recipe titles are intentional
    and must not be rewritten.
23. **All tests live in `tests/`, mirroring `src/`, never in `src/`**, importing
    via `@/` aliases, mocking externals with `vi.mock()` + `vi.hoisted()`, and
    keeping coverage above 80/80/80/75.
24. **Keep the "why" comments.** When you change a decision that carries an
    explanatory comment, update the comment; when you make a non-obvious one, add
    one.
25. **Pages and route handlers `await context.params` and `searchParams`.**
26. **New user-facing URLs built from user input must go through
    `pickSearchContext`/`buildResultsHref`/`buildRecipeHref`**, never string
    concatenation of raw query strings.
27. **New cross-collection writes must cascade.** Deleting a recipe or user must
    clean every collection referencing it; state which ones in the PR.

---

## 9. Known Drift / Open Questions

**Data defects**

The `content` = English invariant was last verified across 115 recipes on
2026-08-24. The corpus has changed since that snapshot; do not treat it as a
current audit. Re-run the language/data audit before relying on this invariant.
At that time, the 21 non-English recipes had distinct `originalContent` and full
`bilingualData`; see section 4.10 for how the repair was performed.

**Dead code and dead schema**

1. Unused `IRecipe` fields: `imageUrl`, `rating`, `reviewCount`, `category`.
   Retained deliberately (ratings and recipe photos are plausible features); the
   `rating_index` exists for them.
2. The bulk markdown importer and its whole dependency chain were deleted on
   2026-08-24. `assets/md/` remains as an archive with nothing reading it.

**Stale copy and docs**

1. `.env.example` was cleaned up to remove `API_PORT`, `API_HOST`,
   `RATE_LIMIT_TTL`, and `RATE_LIMIT_MAX`, which application code does not read.

**Correctness and robustness risks**

1. The rate limiter and both search caches are per-instance; on Vercel the
   documented limits are not global. `sweep()` only runs once the map holds 5 000
   entries.
2. `isApproved` is legacy metadata only and no longer gates cookbook access;
   `list-users.ts` and `manage-users.ts` still expose approval-oriented operations
   with no access-control effect, and should be retired or narrowed.
3. `eslint.ignoreDuringBuilds: true` means lint errors never fail a build, by
   design so a warning cannot block a deploy; the pre-push hook now runs lint,
   tests, and build.
4. The 2026-12 move to `claude-sonnet-5-5` dropped `temperature` (the shopping
   list ran at 0, chat at 0.8) and raised `max_tokens` ~1.5x for the new
   tokenizer (~30% more tokens). Images are billed on the high-resolution tier
   (up to ~2.5x tokens for large photos in `extract-from-image`). Effort levels
   were chosen per call, not swept; revisit if output quality drifts.

**Open questions**

1. Is `GET /api/search` still wanted as a public-ish surface, given the UI no
   longer calls it?
(`assets/md/` is settled: 79 files, kept deliberately as an archive now that the
importer that read them is gone. Nothing in the app reads that directory.)
