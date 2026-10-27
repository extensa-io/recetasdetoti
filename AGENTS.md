# Repository guide

Project instructions for any coding assistant or contributor working in this repository.

## Source of truth

Read `CONTEXT.md` at the repository root before backend, data-model, auth, or architecture changes. Read `.specs/DESIGN.md` before UI changes. These documents describe the intended behavior and conventions; when this guide and `CONTEXT.md` differ, `CONTEXT.md` wins. `BACKLOG.md` records unbuilt scope. Flag code that conflicts with the authoritative docs rather than extending the drift; update the docs when a behavior change makes them stale.

## Project overview

**Las Recetas de Toti** is a recipe cookbook available to anyone with a Google account. Users can browse, search, cook, and share recipes. Admin-only capabilities—such as creating and editing recipes and managing users—remain restricted to explicitly designated admins. The app uses Next.js App Router, MongoDB Atlas without an ORM, Anthropic for recipe assistance, VoyageAI for embeddings, and Atlas reranking when available.

## Useful commands

```bash
npm install
npm run dev              # http://localhost:3000
npm run docker           # full stack with MongoDB + Mongo Express
npm run build
npm run typecheck
npm run lint
npm test                 # Vitest; all tests are under /tests
npm run test:watch
npm run test:coverage
```

Admin, maintenance, and evaluation scripts—including `reembed-recipes`, `eval-search`, `search-stats`, `repair-languages`, and index scripts—are inventoried with their purpose and safety properties in `CONTEXT.md` §7.1. Atlas Search setup steps are in `docs/ATLAS_SEARCH.md`; run commands only when the target database and side effects are understood.

## High-impact constraints

- **Tests live in `/tests`, mirroring `src/`. Never put tests inside `/src`.** Follow `docs/TESTING.md` for patterns and coverage requirements. `npm test` already runs a single suite; use `npm test -- --run` for clarity in scripts.
- **Protect API routes.** Start new API handlers with `requireApproved()` or `requireAdmin()` from `src/lib/api-guard.ts`, as appropriate. `requireApproved()` is a historical name: it now checks for an authenticated Google session only; account approval is not required. `/api/health` and the NextAuth handler are documented exceptions. Read JSON bodies with `readJsonBody()`; do not call `request.json()` directly in new handlers. Some legacy handlers still use direct `request.json()`; do not copy that drift.
- **Keep admin access restricted.** Never make a user an admin through a public signup or user-edit API. Admin assignment is an explicit out-of-band operation documented in `CONTEXT.md`.
- **Never return `embedding.vector`** from any read path. Project it out or select only needed fields.
- **Preserve bilingual search inputs.** `buildSearchText()` and `generateRecipeEmbedding()` must receive `originalContent` and `bilingualData` whenever available.
- **Do not compensate for bad source data in application code.** Fix data with a backed-up, dry-runnable script, and leave original-language recipe titles unchanged.
- **Pages fetch; client components render.** Keep server/client boundaries and pass plain serializable props rather than moving server data fetching into client components.
- **Never commit or push unless explicitly asked.**

## Search and embedding changes

Search relevance is measured, not eyeballed. Run `npm run eval-search` before and after changes to the embedding card, fusion weights, reranker, or `STRONG_MATCH_THRESHOLD`, and report both results. See `CONTEXT.md` §§4.5 and 7.1 for the pipeline and evaluation harness. Atlas Local does not provide production parity for `$rerank`; the application falls back to unreranked fusion when the stage is unavailable, so local relevance may differ from production.

Any change to the embedding card, embedding model, or embedding dimensions also requires the re-embedding and vector-index steps specified in `CONTEXT.md` §8.

## UI changes

Use `.specs/DESIGN.md` as the UI authority. New components belong in `src/components/<domain>/` as named exports, with a sibling CSS Module. Follow the design tokens, typography, spacing, breakpoints, accessibility, and interaction rules there; do not introduce a new styling system or palette. Tests remain under `/tests`.

## Documentation map

| Topic | Reference |
|---|---|
| Goals, architecture, data model, auth/business rules, endpoints, scripts, conventions | `CONTEXT.md` §§1–8 |
| Known drift and open questions | `CONTEXT.md` §9 |
| Visual design, components, responsive behavior, accessibility | `.specs/DESIGN.md` |
| Test layout, conventions, and coverage | `docs/TESTING.md` |
| Atlas Search indexes | `docs/ATLAS_SEARCH.md` |
| Android APK build, signing, and sideloading | `docs/ANDROID_APP.md` |
