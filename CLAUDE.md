# CLAUDE.md

This file provides guidance to Claude Code when working with this repository.

## Project Overview

**Las Recetas de Toti** is a private, invite-only recipe management web application. Key capabilities:
- AI-powered recipe import (paste text, upload images, or fetch from URL)
- Hybrid full-text + vector search via MongoDB Atlas `$rankFusion`
- Bilingual recipe support (Italian, French, Portuguese ↔ English)
- Per-user cooking progress tracking and cooking history
- Recipe sharing via WhatsApp, link copy, or email (Brevo)
- Google OAuth with admin-approval access control
- Installable as a PWA and packaged as an Android app (TWA) — see Android App below

## Tech Stack

- **Framework**: Next.js 15 (App Router, TypeScript, `force-dynamic`)
- **Database**: MongoDB 8+ with Atlas Search + Vector Search (no ORM — raw driver)
- **AI**: Anthropic Claude (`claude-sonnet-4-5`) for recipe processing; VoyageAI (`voyage-4-large`, 1024 dims) for embeddings
- **Auth**: NextAuth v5, Google OAuth only, MongoDB adapter, server-side sessions
- **Styling**: Tailwind CSS + CSS Modules (mixed)
- **State/data fetching**: hand-rolled `fetch` + React `useState`/`useEffect` (no Zustand/TanStack Query/React Hook Form — these were planned but never wired up and have been removed)
- **Validation**: lightweight manual checks in route handlers (no Zod)
- **Container**: Docker & Docker Compose

## Commands

```bash
# Development
npm install
npm run dev              # http://localhost:3000
npm run docker           # full stack with MongoDB + Mongo Express

# Build & validate
npm run build
npm run typecheck
npm run lint

# Tests — all tests live in /tests, NEVER in /src
npm test
npm run test:watch
npm run test:coverage

# Admin scripts (require running MongoDB)
npm run reembed-recipes  # re-embed all recipes + rebuild vector index (--dry-run to preview)
npm run eval-search      # relevance metrics on a labelled query set (--baseline, --verbose)
npm run search-stats     # what real searches did: CTR, failed queries (--days N)
npm run clear-recipes    # delete all recipes
npm run setup-admin      # approve + set admin for nestor.daza@gmail.com

# Manual scripts (run directly with tsx)
tsx --env-file=.env scripts/ensure-indexes.ts       # create all MongoDB indexes
tsx --env-file=.env scripts/create-atlas-indexes.ts # create Atlas Search + Vector indexes
tsx --env-file=.env scripts/backfill-search-text.ts # populate missing searchText fields
```

## Architecture

### Directory Structure

```
src/
├── app/                    # Next.js App Router
│   ├── api/                # Route handlers (see API Routes below)
│   ├── auth/               # signin, error, not-approved pages
│   ├── recipes/[slug]/     # recipe detail + edit pages
│   ├── recipes/new/        # new recipe page (admin)
│   ├── layout.tsx          # root layout (fonts, AuthProvider, force-dynamic)
│   └── page.tsx            # home: landing (unauthed) or recipe list (authed)
├── components/
│   ├── auth/               # AuthProvider, SignInButton
│   └── recipes/            # all recipe UI components (see Components below)
├── lib/                    # shared utilities
│   ├── mongodb.ts          # client singleton (serverless pool tuned), getDb()
│   ├── api-guard.ts        # requireApproved()/requireAdmin() route guards + ok()/fail() helpers
│   ├── ssrf.ts             # assertPublicUrl()/safeFetch() — SSRF protection for user URLs
│   ├── rate-limit.ts       # in-memory fixed-window rate limiter
│   ├── anthropic.ts        # Anthropic client, generateRecipeResponse()
│   ├── bilingual.ts        # generateBilingualData(), BILINGUAL_LANGUAGES
│   ├── cuisines.ts         # CUISINES const array + Cuisine type
│   └── slug.ts             # generateSlug(), MAX_SLUG_ATTEMPTS
└── server/                 # server-only code
    ├── models/             # TypeScript interfaces + getCollection() factories
    └── services/           # business logic (EmbeddingService, search.service, search-submit)

tests/                      # Vitest unit tests — mirrors src/ structure
assets/md/                  # 79 markdown recipe sources; archive only, the importer is deleted
scripts/                    # standalone admin/maintenance scripts (tsx)
docs/ATLAS_SEARCH.md        # Atlas Search setup guide
```

### Access Control

Two-level system stored in `user.authorization`:
- **Unapproved**: the `signIn` callback redirects them to `/auth/not-approved` and no session is issued (this also covers brand-new first-time sign-ins)
- **Approved** (`isApproved: true`): can browse, search, track progress, share
- **Admin** (`isAdmin: true`): can also create, edit, delete recipes; generate bilingual data

Enforcement is defense-in-depth: the `signIn` callback (`src/auth.ts`) blocks unapproved sessions, and every API route re-checks via `requireApproved()`/`requireAdmin()` from `src/lib/api-guard.ts`. The guards read `authorization` off the session (populated by the `session` callback) — no extra DB round-trip.

Bootstrap: run `npm run setup-admin` after first sign-in to approve your own account.

### API Routes

All routes under `src/app/api/`. All except `/api/health` require an authenticated, **approved** session (admin routes require `isAdmin`). AI-backed routes are rate-limited per user via `src/lib/rate-limit.ts`.

| Route | Method | Auth | Purpose |
|---|---|---|---|
| `/api/health` | GET | None | Status check |
| `/api/recipes` | GET | Any | List all recipes (no embedding vectors) |
| `/api/recipes` | POST | Admin | Create recipe — full AI pipeline (see below) |
| `/api/recipes/[slug]` | GET | Any | Fetch single recipe |
| `/api/recipes/[slug]` | PUT | Admin | Update; regenerates embeddings if title/content changed |
| `/api/recipes/[slug]` | DELETE | Admin | Delete recipe + all progress records |
| `/api/recipes/[slug]/bilingual` | POST | Admin | Generate/regenerate bilingual data via Claude |
| `/api/recipes/[slug]/cooking-history` | GET/POST/DELETE | Any | Manage cooking history |
| `/api/recipes/[slug]/progress` | GET/POST/DELETE | Any | Manage ingredient/step progress |
| `/api/recipes/extract-from-image` | POST | Admin | Claude Vision extracts recipe text from 1–5 images |
| `/api/recipes/extract-from-url` | POST | Admin | Fetch URL, strip HTML, extract recipe text via Claude |
| `/api/search/click` | POST | Any | Attribute a result click to a logged search |
| `/api/search/suggest` | GET | Any | Title prefix suggestions for as-you-type (`?q=`, `limit=`) |
| `/api/search` | GET | Any | Hybrid search + rerank (`?q=`, `cuisine=`, `difficulty=`, `limit=`); returns `results` (strong) + `weakResults` |
| `/api/ai/chat` | POST | Any | Claude cooking assistant with recipe RAG context |
| `/api/share/email` | POST | Any | Send recipe share email via Brevo (HTML-escaped, URL must be same-origin, rate-limited) |
| `/api/user/search-preferences` | GET/POST | Any | Manage `autoSelectTopResult` preference |
| `/api/cooking-session` | GET/POST/DELETE | Any | Multi-recipe cooking session (`?slug=` removes one, no slug clears all) |
| `/api/cooking-session/ingredients` | GET | Any | Consolidated shopping list across session recipes (one Claude call) |
| `/api/admin/users` | GET | Admin | List users, unapproved first |
| `/api/admin/users/[id]` | PATCH | Admin | Approve/revoke a user (cannot self-revoke or revoke an admin) |

The UI does **not** search through `GET /api/search`; it posts to the
`runSearchAction` server action in `src/app/actions/search.ts`, which calls
`submitSearch()`. The route is kept for `curl` and eval parity.

Request bodies are read with `readJsonBody()` from `src/lib/api-guard.ts`, which
returns a 400 for malformed or non-object bodies. See `CONTEXT.md` for the full
inventory and the rules for adding routes.

### Recipe Creation AI Pipeline (POST /api/recipes)

Four sequential Claude calls + one Voyage call:
1. **Validate** — detect language, check title, confirm it's a recipe
2. **Translate** — for `it/fr/pt`: translate to English in parallel with step 3
3. **Bilingual data** — for `it/fr/pt`: generate `{ingredients, steps, vocab}` in parallel with step 2
4. **Format** — convert to structured markdown (English headers: Ingredients, Preparation Steps, Notes)
5. **Extract metadata** — `difficulty`, `cuisine`, `servings`, `prepTime`, `cookTime`
6. **Embeddings** — generate Voyage `voyage-4-large` vector from the recipe card (see Embeddings below) + strip markdown to populate `searchText`

### Search Architecture

`GET /api/search` calls `searchRecipesHybrid()` in `src/server/models/recipe.model.ts`:
- Requires `VOYAGE_API_KEY` and MongoDB Atlas 8.0+ with two indexes:
  - `recipe_search_index` — Atlas Search (lucene.standard on title/content/searchText)
  - `recipe_vector_index` — Vector Search (cosine, 1024 dims, on embedding.vector)
- `$rankFusion` combines the vector and text sub-pipelines (reciprocal rank fusion)
- Text sub-pipeline: fuzzy match (`maxEdits: 1`) + wildcard prefix (`term*`) on searchText
- Query embeddings are cached in-memory (5 min TTL) so repeat searches skip the Voyage call
- `numCandidates` for vector search is capped at 1000
- Returns 503 with descriptive error when indexes missing or Atlas not supported

### Reranking and Relevance

`$rankFusion` scores purely by rank, so its vector sub-pipeline contributes its
full candidate list however weak the matches are, and RRF has no way to express
"none of these are any good". A Voyage cross-encoder supplies that judgement via
the **`$rerank`** stage, which runs after fusion inside the same pipeline.

- Model `rerank-2.5` (multilingual), `path: ['title', 'searchText']`
- The candidate pool is deliberately wide (`innerLimit` 60): a cross-encoder can
  only reorder what it is given, so over-fetching helps rather than hurts
- `$rerank` errors if a `path` field is missing, hence the `$set`/`$ifNull` on
  `searchText` before it
- Read the rerank score with `{ $meta: 'score' }`. Do **not** use
  `{ $meta: 'searchScore' }` — that is only valid directly after `$search` and
  silently yields nothing after `$rankFusion`, which is how an earlier ranking
  regression went unnoticed

`STRONG_MATCH_THRESHOLD` (0.55, in `recipe.model.ts`) splits results into strong
and weak. Measured on this corpus: irrelevant results score 0.42–0.48, genuine
matches 0.59+, and a query with no answer in the collection tops out near 0.44 so
nothing clears the bar. `GET /api/search` returns strong matches in `results` and
the rest in `weakResults`; the UI renders the latter under "Possibly related" at
reduced opacity, and `autoSelectTopResult` only fires on a strong match.

**`$rerank` is an Atlas-only Preview feature** requiring MongoDB 8.3+ and the
`$rerank` Project Setting enabled (Atlas covers the Voyage cost; no key needed in
this repo). It does **not** work on Atlas Local, so `npm run docker` and local dev
run the unreranked fallback and local relevance will not match production. The
fallback triggers on the error itself rather than on config, so a Preview change
degrades relevance instead of taking search down. `reranked` in the API response
says which path ran.

Never tune any of this by feel — run the harness:

```bash
npm run eval-search              # 32 labelled queries, current pipeline
npm run eval-search -- --baseline  # without $rerank, for comparison
npm run eval-search -- --verbose   # per-query results
```

The harness labels are hand-written, so treat `forbidden` and `no-answer` as hard
gates and `false-strong` as soft signal. Real usage is the better source: see
Search Logging below.

### As-You-Type Suggestions

`GET /api/search/suggest` powers the dropdown in `SearchBar`. It is deliberately
cheap and shares nothing with hybrid search: one `$search` autocomplete query
against an edgeGram mapping on `title`, with **no embedding call, no
`$rankFusion` and no `$rerank`**. It fires on keystrokes, so it must never invoke
Voyage or a cross-encoder. Measured ~140ms per query.

- `title` carries two mappings on the same path in `recipe_search_index`: the
  standard analyzer for full-text, and `autocomplete` (edgeGram, minGrams 2,
  maxGrams 15, `foldDiacritics: true`). Atlas accepts an array of types per
  field, so no duplicate field is needed. Diacritic folding is why "champin"
  finds "Champiñones".
- The query uses **two** clauses: an exact-prefix `autocomplete` boosted 5x, plus
  a `fuzzy` one as fallback. A single fuzzy clause treats a one-edit match as
  well as an exact prefix, which ranked "Chicken Parm" above "Pargo Rojo" for
  "parg" and "Crab Cakes" above "Spaghetti Carbonara" for "carb".
- Suggestions match **titles only** — they should be dish names a user can
  recognise, not fragments of instructions.
- Suggestions are **not** written to `searchlogs`: logging every prefix would bury
  real queries under "p", "pa", "par".
- Errors return an empty list rather than a failure, so the dropdown never has to
  render an error state mid-typing.

Client behaviour (`SearchBar.tsx`): 140ms debounce, minimum 2 characters, a
sequence guard so a slow response for "par" cannot overwrite newer results for
"pargo", arrow-key navigation with `aria-activedescendant`, Escape to dismiss, and
`onMouseDown` rather than `onClick` because the outside-click handler closes the
dropdown before a click would fire. Selecting a suggestion navigates straight to
the recipe; plain Enter still runs the full hybrid search.

Note `scripts/create-atlas-indexes.ts` now **updates** `recipe_search_index` in
place when it already exists, rather than skipping. Skipping meant a mapping added
after the index was first created never took effect.

### Search Logging

`GET /api/search` writes an `ISearchLog` per search recording the query, filters,
`responseTime`, `reranked`, `strongCount`, and the full ranking that was shown
(slug, position, score, strong). It returns the log's id as `searchId`, and
clicking a result posts to `/api/search/click` to attach `{recipeId, position}` to
that log. Clicks use `fetch(..., { keepalive: true })` because the browser would
otherwise cancel the request during navigation, and `autoSelectTopResult` logs a
position-1 click since auto-navigation is still a choice of result.

Both paths are non-blocking by design: `logSearch()` and `recordSearchClick()`
never throw, and an unparseable session id degrades logging rather than failing
the search. Clicks are scoped by `userId` so one user cannot append to another's
log.

```bash
npm run search-stats            # last 30 days
npm run search-stats -- --days 7
```

The two sections worth acting on: **no confident answer** lists queries that
returned zero strong matches (a missing recipe, or a retrieval failure worth
adding to `eval-search.ts`), and **clicked a weak result** means the reranker
demoted something the user actually wanted, i.e. `STRONG_MATCH_THRESHOLD` is too
high for that query.

### Embeddings

`EMBEDDING_MODEL` / `EMBEDDING_DIMENSIONS` in
`src/server/services/embedding.service.ts` are the single source of truth, and
`EMBEDDING_DIMENSIONS` must equal `numDimensions` on `recipe_vector_index`. The
index scripts import the constant rather than hardcoding it.

`buildSearchText()` (`src/lib/search-text.ts`) builds the lexical counterpart and
takes an optional third argument carrying `originalContent` and `bilingualData`.
Passing those is **load-bearing**: once a recipe is translated, `content` is
English and its foreign terms exist only in the original-language fields, so
omitting them silently breaks queries like "pargo". Every caller must pass them
where available.

Recipes are **not** embedded as raw markdown. `buildEmbeddingText()`
(`src/lib/embedding-text.ts`) builds a compact "recipe card" of title, original
title, cuisine, dish type, timings, and normalised ingredient names in both
English and the original language. Preparation steps are deliberately excluded:
they are near-identical across the corpus and, when embedded, dominated the
vector and pulled every recipe toward a shared centroid, which made ANN ranking
close to arbitrary. Original-language ingredient names are what let a foreign
query term ("pargo") reach an English-titled recipe.

All three write paths (`POST /api/recipes`, `PUT /api/recipes/[slug]`,
the repair script) pass structured fields to `generateRecipeEmbedding()`, which
builds the card internally so the three cannot drift apart. Note that the PUT
route regenerates the vector when any card-relevant field changes, not just
title/content.

Changing the model, the dimension, or the card requires re-embedding the whole
collection and rebuilding the vector index:

```bash
npm run reembed-recipes -- --dry-run   # print cards, write nothing
npm run reembed-recipes                # re-embed, then rebuild the index
```

Search degrades between the vector write and the index finishing its rebuild.

### Bilingual Recipes

`BILINGUAL_LANGUAGES = new Set(['it', 'fr', 'pt', 'es'])` in `src/lib/bilingual.ts` is the single source of truth.

**Language detection.** `detectLanguageFromContent()` scores distinct marker
terms per language and takes the highest, requiring at least 2 hits. Two rules
matter when editing the marker lists: no term may collide with an English word
(`four` used to match "four cloves" and made English recipes French), and no term
may be shared between languages (`ingredientes` used to sit in both the pt and es
lists, so Spanish recipes came out Portuguese). The `title` argument is
**deliberately not scored** — titles are foreign dish names even in English
recipes, and "Spaghetti Aglio E Olio" was misclassified as Italian on its title
alone. It is a heuristic: anything that *rewrites* content must use AI detection
as `POST /api/recipes` does. `languageMarkerScores()` exposes the raw counts so
repair tooling can flag low-confidence classifications for AI adjudication.

**Invariant status.** `content` = English holds across all 115 recipes as of
2026-08-24. The deleted bulk importer never translated, so its non-English rows
violated it; those were repaired by `npm run repair-languages`, which is
idempotent, backs the collection up first, and never touches titles.

The last offender was not an importer row at all: it came from
`POST /api/recipes`, where an unparseable (fenced) validation reply silently
defaulted `language` to `'en'` and skipped translation. Both holes are now closed
— see `parseModelJson()` and `reconcileDetectedLanguage()`. Note that
`POST /api/recipes/[slug]/bilingual` still does not translate; it only generates
`bilingualData` from the text it is given.

Bilingual recipes store:
- `content` — English version
- `originalContent` — original language
- `bilingualData.ingredients[]` — `{original, english}` pairs
- `bilingualData.steps[]` — `{original, english, vocab[{word, translation}]}` 
- `bilingualData.vocabLegend[]` — consolidated vocabulary

`BilingualRecipeContent` renders side-by-side columns with vocabulary tooltips. Progress is local-only (not persisted) in the bilingual view.

### Data Layer

No ORM — raw MongoDB driver throughout.

One pattern, no abstraction over the driver: each file in `src/server/models/` owns a collection and exports its interface, a `get*Collection()` factory, and the queries for it as plain functions (e.g. `findProgress`, `upsertProgress`, `deleteProgress` in `user-recipe-progress.model.ts`).

`src/server/repositories/` no longer exists. `BaseRepository`, `RecipeRepository`, and `RecipeService` were deleted along with the importer they served; do not reintroduce a repository or service layer.

### Database Collections

| Collection | Model | Purpose |
|---|---|---|
| `recipes` | `IRecipe` | Recipes with embeddings and searchText |
| `users` | `IUser` | Users with authorization, preferences |
| `cooking_history` | `ICookingHistory` | Per-user per-recipe cooking events |
| `user_recipe_progress` | `IUserRecipeProgress` | Checked ingredient/step indices |
| `searchlogs` | `ISearchLog` | Search analytics |
| `accounts`, `sessions`, `verification_tokens` | NextAuth | Auth adapter collections |

### Key Conventions

- **Slugs**: snake_case with `_` separators (not hyphens). Collision resolution appends `_<counter>` (lib) or `_<timestamp>` (POST route).
- **No embedding vectors in responses**: `GET /api/recipes`, `GET /api/recipes/[slug]`, the recipe detail page, and every model read path all project out `embedding.vector`. Hot slug lookups (progress, cooking-history, cooking-session) project `_id` only.
- **Next.js 15 async params**: All route handlers and pages use `const { slug } = await context.params`.
- **API responses**: `{ success: boolean, data?, error? }` — consistent throughout.
- **`force-dynamic`**: Root layout exports this to disable static generation globally.
- **CSS**: Component-scoped styles in `.module.css` files; Tailwind for utilities.

## Design System

Two palettes coexist, matching the two styling systems. Use whichever belongs to
the file you are editing rather than converting between them.

**CSS custom properties** (`src/app/globals.css`) — the cookbook look used by all
CSS Modules, and the one to reach for in new UI:

| Token | Value | Use |
|---|---|---|
| `--cream` | `#faf6ef` | Page background |
| `--ink` | `#1a1208` | Body text |
| `--tomato` | `#c0392b` | Headings, primary accent |
| `--olive` | `#5a6b2a` | Secondary accent |
| `--gold` | `#b8860b` | Tertiary accent |
| `--rule` | `#d4c5a9` | Borders and dividers |
| `--it-bg` / `--en-bg` | `#f5ede0` / `#eef3e6` | Bilingual column backgrounds |

**Tailwind scales** (`tailwind.config.ts`) — used by components still on utility
classes: `primary-500` Paprika Red `#E34234`, `secondary-400` Saffron Yellow
`#F4C430`, `accent-500` Avocado Green `#568203`, `chocolate-800` Dark Chocolate
`#3B2F2F`.

**Fonts** (loaded in `layout.tsx`): Playfair Display (`--font-playfair`) for
headings, Crimson (`--font-crimson`) for body and italic taglines.

## Environment Variables

Copy `.env.example` to `.env`:

```
MONGODB_URI             # Atlas URI (prod) or mongodb://localhost:27017 (dev)
MONGODB_DATABASE        # recetas-de-toti
NEXT_PUBLIC_API_URL     # App base URL
ANTHROPIC_API_KEY       # Required for all recipe creation and AI chat
VOYAGE_API_KEY          # Required for search (embeddings)
NEXTAUTH_URL            # App base URL (for NextAuth redirects)
NEXTAUTH_SECRET         # JWT signing secret
GOOGLE_CLIENT_ID        # Google OAuth app
GOOGLE_CLIENT_SECRET    # Google OAuth app
BREVO_API_KEY           # Email sharing (optional)
BREVO_SENDER_EMAIL      # Sender address
BREVO_SENDER_NAME       # Display name (default: "Recetas de Toti")
```

## Docker Services

```
mongodb      port 27017   mongodb/mongodb-atlas-local (supports Atlas Search locally)
app          port 3000    Next.js dev server
mongo-express port 8081   MongoDB web UI
```

MongoDB image is `mongodb-atlas-local` — required to run Atlas Search indexes locally.

## Testing

- Framework: Vitest with `happy-dom` environment
- **All test files live in `/tests`, mirroring `src/` — never inside `src/`**
- Imports in test files use `@/` aliases, never relative paths
- All external dependencies mocked with `vi.mock()` + `vi.hoisted()`
- Coverage measured on `src/lib/**` and `src/server/**` only
- Thresholds: 80% statements/functions/lines, 75% branches
- Pre-push git hook enforces tests before pushing

## Deployment

Deployed on Vercel (region: `iad1`) at `https://www.recetasdetoti.com`. Requires MongoDB Atlas (not Atlas Local) in production with both Atlas Search indexes created via `scripts/create-atlas-indexes.ts`.

## Android App (PWA / TWA)

The app is an installable PWA that is packaged for Android as a **Trusted Web Activity (TWA)** — a full-screen Chrome container wrapping the live deployed site, not an embedded WebView. Because it uses real Chrome, Google OAuth works (embedded WebViews are blocked by Google) and the recipe-image file input opens the native camera. App changes ship by deploying to Vercel; no rebuild/re-release is needed for content or feature updates.

PWA layer (in this repo):
- `src/app/manifest.ts` — web app manifest served at `/manifest.webmanifest` (relative `start_url`/`scope`, `display: standalone`)
- `public/sw.js` — minimal service worker; caches only the static icons and **never** caches navigations, API responses, or authenticated content (the app is `force-dynamic`)
- `src/components/ServiceWorkerRegistrar.tsx` — registers the SW in production only; mounted in `layout.tsx`
- `public/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` — PWA icons generated from `public/favicon.svg`
- `public/.well-known/assetlinks.json` — Digital Asset Links; package name `com.recetasdetoti.app`, SHA-256 fingerprint filled in after the TWA is signed

The APK is built outside the repo with Bubblewrap (`@bubblewrap/cli`, JDK 17). Full build/sign/sideload steps are in `docs/ANDROID_APP.md`.
