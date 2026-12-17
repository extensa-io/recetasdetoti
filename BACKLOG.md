# BACKLOG.md

Unbuilt scope for **Las Recetas de Toti**.

`CONTEXT.md` describes what the app *is*; this file holds what it is not yet.
Every item below is backed by something in the repository, cited so it can be
verified rather than trusted. Nothing here is a commitment, and nothing here is a
speculative product idea: if a feature is listed, the code already implies it.

When an item is finished, delete it here and update `CONTEXT.md` in the same
change. When something is decided against, move it to "Not planned" so it stops
coming back.

---

## 1. Built but unreachable

Work that exists in the codebase with no way to use it. These are the cheapest
wins, since the hard part is already done.

### AI cooking assistant has no UI
`POST /api/ai/chat` is complete: authentication-gated, rate limited at 20/min, and it
grounds Claude's answer in recipe context. **No component calls it.** Verified by
searching all of `src/` for `ai/chat`.

Two sub-items if this is picked up:
- The RAG lookup uses the legacy `$text: { $search: message }` index, not the
  hybrid search the rest of the app uses, so the assistant retrieves worse
  context than the search box does (`src/app/api/ai/chat/route.ts:46`).
- That route is the **only** remaining `$text` consumer, which is the sole reason
  `text_search_index` still exists (`scripts/ensure-indexes.ts:20`). If the chat
  moves to hybrid search, that index can be dropped.

---

## 2. Schema exists, feature does not

Fields that are persisted and indexed but never written by any route. Kept
deliberately (see `CONTEXT.md` section 9), so each one is a decision, not a bug.

- **Ratings and reviews.** `rating` and `reviewCount` on `IRecipe`, plus
  `rating_index`. The former importer wrote `0`; nothing writes them now.
- **Recipe photos.** `imageUrl` on `IRecipe`, never written. `next.config.mjs`
  already allows one remote host (`lh3.googleusercontent.com`, for avatars), so
  this would need an image host and an upload path. There is currently no upload
  pipeline: images sent to `extract-from-image` go to Claude and are discarded.
- **`category`.** A `string[]` written only by the deleted importer.

---

## 3. Decisions pending

- **`GET /api/search`.** Retained for `curl` and eval-harness parity after the UI
  moved to the `runSearchAction` server action. Keep as a deliberate surface, or
  delete and give the harness a direct call?
- **Dark mode.** Not implemented, and the CSS custom properties in `globals.css`
  are raw primitives (`--cream`, `--ink`) with no semantic layer
  (`--surface`, `--text`) to swap, so this needs a token redesign first, not just
  a media query. See `.specs/DESIGN.md` section 1.7.

---

## 4. Backend debt

- **`.env.example` cleanup.** Declares `API_PORT`, `API_HOST`, `RATE_LIMIT_TTL`,
  and `RATE_LIMIT_MAX`; no code reads any of them. Remove the stale entries and
  update the template's deployment notes when next cleaning up environment docs.
- **Rate limiting is per-instance.** `src/lib/rate-limit.ts` is an in-memory
  fixed-window counter, so on Vercel the documented limits are per serverless
  instance rather than global, and `sweep()` only runs once the map holds 5000
  entries. The same applies to both search caches in `search.service.ts`. Durable
  limits would need external state.
- **Legacy approval metadata remains in user records and admin tooling.** It no
  longer gates cookbook access; the admin PATCH approval endpoint returns 410.
  `list-users.ts` still defaults to showing only records flagged unapproved, and
  `manage-users.ts --approve/--revoke` still mutate metadata with no access effect.
  Remove or narrow these options to avoid misleading operators.
- **`ok()`/`fail()` adoption.** Only some handlers use the helpers; the rest
  hand-roll `NextResponse.json` with the same shape. Worth finishing so the
  envelope has one implementation.
- **`GET /api/search/suggest` returns 200 when rate limited**, not 429, so the
  dropdown never shows an error mid-typing. Deliberate, but it makes the limit
  invisible to any other caller.
- **The bilingual route does not translate.** `POST /api/recipes/[slug]/bilingual`
  generates `bilingualData` from whatever text it is given; it never populates
  `originalContent` or produces English `content`. Routing it through
  `translateRecipeToEnglish()` would let it repair a recipe on its own instead of
  requiring `scripts/repair-recipe-languages.ts`.
- **Lint has no CI enforcement.** Next 16 removed the `eslint.ignoreDuringBuilds`
  key along with `next lint`, so `next build` does not lint at all and
  `.githooks/pre-push` is the only gate. A hook is bypassable with `--no-verify`
  and does not run on the Vercel side; there is no `.github/workflows` in this
  repo to catch that.
- **Recipe uploads are capped at ~3.3 MB.** `extract-from-image` receives files
  base64 in a JSON body, so Vercel's 4.5 MB function body limit caps uploads far
  below Anthropic's 32 MB PDF limit (`src/lib/upload-limits.ts`). Uploading from
  the browser straight to Vercel Blob and passing Claude a URL `document`/`image`
  source would lift the cap; it needs `@vercel/blob`, a Blob store
  (`BLOB_READ_WRITE_TOKEN`), and deleting files after extraction.

---

## 5. UI and design debt

Full detail, with counts and file names, is in `.specs/DESIGN.md` section 6. The
items worth scheduling:

- **Two palettes for the same semantics.** `#E34234` appears 47 times hardcoded in
  CSS Modules against `--tomato #c0392b` 25 times, sometimes on the same element
  in different files. Converting the four Tailwind-styled files (the three
  `auth/*` pages and `SignInButton`) onto tokens would let the Tailwind colour
  scales be deleted.
- **Tokens written with hardcoded fallbacks.** Every usage is
  `var(--tomato, #c0392b)`, duplicating the hex app-wide; one is simply wrong
  (`var(--ink, #3B2F2F)` where `--ink` is `#1a1208`).
- **Tailwind's gray ramp leaked into CSS Modules** with no token: `#e5e7eb` 32
  times, `#6b7280` 15, `#9ca3af` 13, and more, all clashing with the warm
  neutrals.
- **Two eras of page chrome.** `admin/users` and `recipes/new` share a
  white-to-`#fef2f2` gradient design unrelated to the cookbook palette used by
  the rest of the app.
- **Four duplicated stylesheets**: the two recipe forms share about 200 lines and
  break at different widths; `RecipeMenu` and `CookingHistory` duplicate the whole
  confirm-dialog block; `RecipeContent` and `CookingIngredients` duplicate the
  ingredients box.
- **No spacing, radius, or type scale**: 33 font sizes, 67 padding combinations,
  10 radii, 11 shadows, with `--text-recipe` the only sizing token.
- **Breakpoint drift**: `640px` in three files against `768px` in seven for the
  same intent.
- **Six rotation animations**, five of them named `spin` with two different
  bodies.
- **`manifest.ts` `background_color: #FFF8DC`** matches no CSS token, so the PWA
  splash differs from `--cream`.
- **Unstyled error surfaces**: `error.tsx`, `global-error.tsx`, `not-found.tsx`,
  and the recipe edit page use inline styles and carry none of the brand.

---

## 6. Accessibility

Present state is recorded in `.specs/DESIGN.md` section 4.5. `SearchBar` is the
reference implementation; these are the gaps against it.

- **Modals lack dialog semantics.** `SearchSettings`, `RecipeMenu` (delete and
  share), and `CookingHistory` (reset) have no `role="dialog"`, no `aria-modal`,
  no focus trap, and no Escape handler; their overlays are click-catching `div`s.
  `CookingSessionBar` is the only component that does this correctly.
- **`RecipeMenu`'s dropdown** has no `role="menu"`/`menuitem`, no
  `aria-expanded`, and no Escape handler, unlike `SignInButton`'s menu.
- **`BilingualRecipeContent`** English ingredient and step cells are click
  targets with no role, `tabIndex`, or key handler, so the bilingual view is
  mouse-only.
- **No focus-visible styling.** The `0 0 0 3px rgba(227,66,52,.1)` ring is
  copy-pasted into three files and covers only text inputs; buttons, links, chips,
  and menu items have no focus style at all.
- **No `prefers-reduced-motion`** anywhere, despite six animations.
- **Vocab tooltips rely on the native `title` attribute**, which is unavailable to
  touch and most screen readers.
- **`RecipeMenu` uses the deprecated `onKeyPress`**; no skip link exists; avatars
  use raw `<img>` rather than `next/image`.

---

## 7. Testing

- **Component coverage is one file.** Only `SearchBar` has behavioural tests. The
  cooking-session flow, the bilingual view, and the two recipe forms have none,
  and components are excluded from the coverage thresholds, so this is invisible
  in the numbers.
- **The eval harness labels are hand-written.** `CONTEXT.md` section 7.1 says to
  treat `forbidden` and `no-answer` as hard gates and `false-strong` as soft
  signal; real click data from `npm run search-stats` is the better source and
  could replace some labels.

---

## 8. Dependency debt

- **Refactor six effects that call `setState` synchronously.**
  `react-hooks/set-state-in-effect` is new in the `eslint-config-next` 16 config
  and errors by default; it is downgraded to a warning in `eslint.config.mjs`
  (with the reasoning inline) so the Next 16 upgrade did not have to carry a
  behavioural refactor. Affected: `SearchBar.tsx:75`, `RecipeList.tsx:97`,
  `RecipeContent.tsx:28`, `CookingHistory.tsx:43`,
  `CookingSessionProvider.tsx:75`, `AdminUsersView.tsx:41`. Five have no test
  coverage (see section 7), which is the main reason to add tests first.
  `SearchBar`'s effect is deliberate and regression-tested: it gates suggestions
  on typing rather than on the seeded URL value. Read those tests before
  touching it. Restore the rule to `error` once done.
- **`CookingHistory.tsx:44` has a missing `fetchHistory` dependency.** Also newly
  surfaced by the Next 16 config, also left as a warning.
- **ESLint is stuck between two unsupported options.** Pinned to 9.39.5 because
  `eslint-config-next@16.3.3` bundles `eslint-plugin-import` and
  `eslint-plugin-jsx-a11y` capped at `eslint ^9`, while npm reports 9.x as EOL.
  Move to 10 once those plugins declare support; installing 10 now produces unmet
  peer warnings.
- **`@auth/mongodb-adapter` declares `mongodb: "^6"`, forced to `^7` by an
  override.** The driver moved to `^7.6.0` on 2026-08-28. The unmet peer broke
  production deploys outright (Vercel's `npm install` resolves against a clean
  tree and hard-fails with `ERESOLVE`), fixed the same day by an `overrides`
  block pinning the adapter's `mongodb` to `$mongodb`. Remove the override once
  Auth.js ships an adapter with a `^7` peer range.
  Two properties of this worth keeping in mind:
  - **The tests do not cover it.** `mongodb-memory-server-core` depends on
    mongodb `^6.9.0` directly rather than peering, so it keeps a nested
    `6.21.0` and every integration test runs on **driver 6**. Production runs
    driver 7. The adapter is on the path of every authenticated request
    (`session: { strategy: 'database' }`, `src/auth.ts:16`), so the only real
    check is a live sign-in after deploy.
  - **Never install with `--legacy-peer-deps` here.** It silently omits optional
    peers: it dropped `@testing-library/dom` once, breaking the `SearchBar`
    suite. That package is now an explicit `devDependency` so it cannot vanish
    again, but the flag is no longer needed at all.
- **Nothing verifies a clean dependency resolve before push.** `.githooks/pre-push`
  runs lint, tests, and build against the existing `node_modules`, none of which
  performs a full peer resolve, which is why the `ERESOLVE` above reached
  production twice. Consider adding an `npm ci` (or a `--dry-run` install against
  an empty tree) to the hook, or checking the deployment state after each push.

---

## Not planned

Recorded so these do not get re-proposed. Rationale in `CONTEXT.md` section 1.

- **Reviving the bulk markdown importer.** Deleted 2026-08-24 and never to be run
  again. `assets/md/` stays as an archive that nothing reads.
- **Public signup, multi-tenancy, offline mode, an ORM, a client state library, a
  form library, a schema validator.** All absent by choice.
- **Rewriting original-language recipe titles.** Deliberate: "Lentejas" and
  "Ragù Napoletano" stay as they are, even when `content` is English.
