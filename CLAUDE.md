# CLAUDE.md

This file provides guidance to Claude Code when working with this repository.

**Read `CONTEXT.md` at the project root before backend/architecture changes, and
`.specs/DESIGN.md` before UI changes.** They are the single authoritative
reference for this app: architecture, data model, business rules, conventions, the
design system, and the rules every change must follow. This file is the short
brief; `CONTEXT.md` is the full rulebook, and where the two diverge, `CONTEXT.md`
wins. Unbuilt scope lives in `BACKLOG.md`.

Code that contradicts `CONTEXT.md` is drift: flag it, instead of extending it.

## What this is

**Las Recetas de Toti** is a private, invite-only recipe cookbook: AI-assisted
recipe import, hybrid full-text + vector search with a cross-encoder rerank,
bilingual side-by-side recipes, per-user cooking progress and history. Next.js 15
App Router on Vercel, MongoDB Atlas with no ORM, Anthropic Claude and VoyageAI.

## Commands

```bash
npm install
npm run dev              # http://localhost:3000
npm run docker           # full stack with MongoDB + Mongo Express

npm run build
npm run typecheck
npm run lint

npm test                 # all tests live in /tests, NEVER in /src
npm run test:watch
npm run test:coverage
```

Admin, maintenance, and evaluation scripts (`reembed-recipes`, `eval-search`,
`search-stats`, `repair-languages`, the index scripts, and the rest) are
inventoried with their purpose and safety properties in `CONTEXT.md` section 7.1.

## Before you touch search or embeddings

Relevance is measured, never eyeballed. Run `npm run eval-search` before and
after any change to the embedding card, the fusion weights, the reranker, or
`STRONG_MATCH_THRESHOLD`, and report both numbers. `CONTEXT.md` section 4.5
explains the pipeline and section 7.1 the harness.

Note that `$rerank` is an Atlas-only Preview feature and does not work on Atlas
Local, so `npm run docker` and local dev run the unreranked fallback: local
relevance will not match production.

## Where things are documented

| Topic | Read |
|---|---|
| Goals, non-goals, what this app deliberately does not do | `CONTEXT.md` §1 |
| Architecture, module map, entry points, why the code is shaped this way | `CONTEXT.md` §2 |
| Collections, every field, indexes, embedding vs referencing | `CONTEXT.md` §3 |
| Auth and approval, the AI creation pipeline, search, cooking, sharing | `CONTEXT.md` §4 |
| Stack versions, naming, error handling, testing patterns, known inconsistencies | `CONTEXT.md` §5 |
| Every endpoint: method, auth, rate limit, request and response shape | `CONTEXT.md` §6 |
| Scripts, third-party integration behaviour, env vars, deploy, PWA/TWA | `CONTEXT.md` §7 |
| **Rules every change must follow** | `CONTEXT.md` §8 |
| Known drift and open questions | `CONTEXT.md` §9 |
| Colours, type, spacing, components, breakpoints, accessibility | `.specs/DESIGN.md` |
| Test layout, conventions, coverage thresholds | `TESTING.md` |
| Atlas Search index setup | `docs/ATLAS_SEARCH.md` |
| Android APK build, sign, sideload | `docs/ANDROID_APP.md` |

## Non-negotiables

Repeated here because they are the ones that cause silent damage, and this file is
always in context while `CONTEXT.md` is not. All of them are covered in full in
`CONTEXT.md` section 8.

- **All tests live in `/tests`, mirroring `src/`. Never inside `src/`.**
- **Every API route starts with `requireApproved()` or `requireAdmin()`**, and
  reads its body with `readJsonBody()`.
- **Never return `embedding.vector`** from any read path.
- **`buildSearchText()` and `generateRecipeEmbedding()` always receive
  `originalContent` and `bilingualData`** where available; omitting them silently
  breaks foreign-language search.
- **Never add code to compensate for bad source data.** Fix the data with a
  backed-up, dry-runnable script, and leave original-language recipe titles alone.
- **Never commit or push unless asked.**
