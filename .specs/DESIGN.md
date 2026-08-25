# DESIGN.md

Authoritative visual and UI rulebook for **Las Recetas de Toti**.

Everything here was read out of the code, not inferred from names. It is the
target state as well as the record: where two systems coexist, the section says
which one wins going forward. UI that contradicts this file is drift, listed in
section 6, and must not be used as precedent.

Functional and architectural rules live in `../CONTEXT.md`.

---

## 1. Visual Identity

### 1.1 The canonical palette: CSS custom properties

Defined once, in `src/app/globals.css` inside `@layer base { :root { … } }`. This
is the cookbook look, it is what all 18 CSS Modules use, and it is the palette to
reach for in new UI.

| Token | Value | Used for |
|---|---|---|
| `--cream` | `#faf6ef` | Page and `body` background, page containers, nav bars, empty-state fill, chips, suggestions dropdown |
| `--ink` | `#1a1208` | Body text, titles, recipe body, list link text |
| `--tomato` | `#c0392b` | Primary accent: nav title, hero title and tagline, back links, step numbers, hard badge, checkbox `accent-color`, strikethrough, spinner leading edge, modal confirm |
| `--olive` | `#5a6b2a` | Secondary accent: easy badge, cooking badge, Start-cooking button, cooking list-item border, English vocab column text |
| `--gold` | `#b8860b` | Tertiary accent: section labels (`h3`), medium badge, legend title, "Recently opened" and "Possibly related" headings, suggestion cuisine, vocab dashed underline |
| `--rule` | `#d4c5a9` | Every hairline rule, border, table grid line, separator, spinner track |
| `--it-bg` | `#f5ede0` | Original-language column background, ingredient rows, active suggestion, search-error panel |
| `--en-bg` | `#eef3e6` | English column background, step cards |
| `--text-recipe` | `1.1875rem` | The one sizing token: recipe list titles, ingredient labels, step labels, cuisine text |

There is **no** dark-mode block, no `prefers-color-scheme` rule, and no semantic
layer (`--surface`, `--danger`, `--focus`) above these primitives.

### 1.2 The secondary palette: Tailwind scales

`tailwind.config.ts` extends the theme with four full scales, anchored on:

- `primary-500` Paprika Red `#E34234`
- `secondary-400` Saffron Yellow `#F4C430`
- `accent-500` Avocado Green `#568203`
- `chocolate-800` Dark Chocolate `#3B2F2F`

These are referenced **only** by the four Tailwind-styled files: the three
`src/app/auth/*` pages and `src/components/auth/SignInButton.tsx`. The CSS Modules
never reference them. `plugins: []`; `content` covers `src/pages`, `src/components`,
`src/app`.

Note the collision: `primary-500 #E34234` and `--tomato #c0392b` are both live
brand reds, and `#E34234` also appears 47 times hardcoded inside CSS Modules.
`accent-500 #568203` similarly duplicates `--olive`, and `secondary-400 #F4C430`
duplicates `--gold`. Section 6 covers this; the token is the winner.

### 1.3 Brand chrome outside CSS

`src/app/manifest.ts`: `theme_color: '#E34234'`, `background_color: '#FFF8DC'`.
`src/app/layout.tsx` `viewport.themeColor: '#E34234'`. `#FFF8DC` (cornsilk) exists
nowhere else in the app and does not match `--cream`.

### 1.4 Typography

Loaded with `next/font/google` in `src/app/layout.tsx`, both `display: 'swap'`,
both exposed as CSS variables on `<html>`:

- **Playfair Display** → `--font-playfair`, subset `latin`. All headings
  (`globals.css` sets `h1–h6 { font-family: var(--font-playfair), Georgia, serif }`).
- **Crimson Pro** → `--font-crimson`, weights `300`/`400`, styles normal and
  italic. Body text and italic taglines.

Base: `body { font-family: var(--font-crimson), Georgia, 'Times New Roman', serif;
font-size: 1.05rem; line-height: 1.7 }`.

Tailwind maps `fontFamily.sans`, `.serif` → Crimson and `.display` → Playfair, so
`font-sans` renders a serif.

**There is no type scale.** 33 distinct `font-size` values appear across the CSS
Modules, from `0.6rem` to `3.25rem`, including off-grid values
(`0.6875rem`, `0.8125rem`, `0.9375rem`, `1.0625rem`, `1.15rem`), two px values
(`14px`, `20px`), one fluid value (`clamp(1.75rem, 4vw, 2.75rem)`), and the single
token `var(--text-recipe)`.

Weights are disciplined: only `400`, `500`, `600`, `700`. Line heights: `1`,
`1.05`, `1.1`, `1.15`, `1.4`, `1.5`, `1.55`, `1.6`, `1.75`, plus two rem-based
values in `page.module.css`. Letter-spacing: `-0.02em` on display titles, then
`0.03`–`0.1em` on uppercase labels, plus a stray `0.5px`.

Monospace `'Courier New', Courier, monospace` on the markdown `.textarea` in
`NewRecipeForm.module.css` and `EditRecipeForm.module.css`. One system-sans stack
exists, on `.urlInput` in `NewRecipeForm.module.css`, and it is an anomaly.

### 1.5 Spacing, radius, shadows

**No scale exists for any of these.** Every value is a literal per rule.

- **Gap**: `0`, `0.2`, `0.25`, `0.35`, `0.375`, `0.4`, `0.5`, `0.6`, `0.75`, `1`,
  `1.5rem`, plus `8px`/`12px`.
- **Padding**: 67 distinct combinations, mixing a rough 0.25rem rhythm with
  off-grid values (`0.15rem 0.55rem`, `0.3125rem 0.875rem`, `0.55rem 1.1rem`) and
  px-based values (`4px`, `12px 16px`, `10px 20px`, `24px`).
- **Radius**: `2`, `3`, `4`, `6`, `8`, `10`, `12`, `16px`, `50%`, `999px`. The
  editorial surfaces use `4px`/`6px`; the forms, admin, and modal family uses
  `8px`/`12px`/`16px`. Pills are `999px` in three files and `12px`/`16px` in
  others.
- **Shadow**: 11 literal values, from `0 2px 4px rgba(0,0,0,.1)` up to
  `0 20px 25px -5px rgba(0,0,0,.1), 0 10px 10px -5px rgba(0,0,0,.04)`. Two are
  directional and intentional: `0 -2px 10px rgba(26,18,8,.08)` on the cooking
  session bar (upward, because it is fixed to the bottom) and
  `0 8px 24px rgba(26,18,8,.14)` on the search suggestions dropdown.
- **Focus ring**: `box-shadow: 0 0 0 3px rgba(227,66,52,.1)` with `outline: none`,
  copy-pasted into three files. This is the de-facto focus token and applies only
  to inputs, selects, and textareas.

Two spacing rules are structural and must survive refactors:
`body.has-cooking-bar { padding-bottom: 4.5rem }` in `globals.css`, and
`padding-bottom: calc(0.6rem + env(safe-area-inset-bottom, 0px))` in
`CookingSessionBar.module.css` (the only safe-area handling in the app, and it
matters for the Android TWA).

### 1.6 Iconography and imagery

**No icon package.** Every icon is a hand-inlined SVG at its call site, drawn in a
Feather/Lucide idiom (`stroke="currentColor"`, `strokeWidth` 2ish, 24-box
viewBox), duplicated wherever needed. The WhatsApp glyph in `RecipeMenu.tsx` is an
inlined brand path.

Emoji carry real semantics: `RecipePageClient.tsx` holds `DIVIDER_ICONS`, a map of
13 cuisines to a divider emoji with `🍴` as the fallback, and
`LANGUAGE_UI` in `src/lib/languages.ts` gives each bilingual language a flag and a
divider icon with a neutral `🌐` fallback.

Imagery is limited to Google avatars (rendered with raw `<img>`, not
`next/image`, in `SignInButton` and `AdminUsersView`) and the PWA icon set in
`public/`. There is no recipe photography anywhere; `imageUrl` on `IRecipe` is
never populated.

### 1.7 Theming

None implemented. Single light theme, no dark mode, no multi-brand, no
`prefers-color-scheme`, no `prefers-reduced-motion`.

---

## 2. Component Library

### 2.1 In-house vs library

**Everything is in-house.** No shadcn, MUI, Radix, Headless UI, icon package, or
CSS-in-JS. The only UI-adjacent dependencies are `tailwindcss`, `postcss`,
`autoprefixer`, `next/font`, `next-auth/react` (`SessionProvider`, `useSession`,
`signIn`, `signOut`), and `react-dom`'s `useFormStatus`.

### 2.2 Inventory

Every component under `src/components/` is a **Client Component**. There is not
one server component in that directory.

| Component | Purpose | Props | Styling | Variants / states |
|---|---|---|---|---|
| `ServiceWorkerRegistrar` | Registers `/sw.js` in production only; renders `null` | – | – | – |
| `auth/AuthProvider` | Wraps NextAuth `SessionProvider` | `children` | – | – |
| `auth/SignInButton` | Google sign-in, or avatar + account menu | – | **Tailwind only** | loading (disabled), signed-in (avatar or initial fallback + menu), signed-out |
| `admin/AdminUsersView` | Approve/revoke users | – | CSS Module | filter tabs pending/approved/all; `adminBadge`/`approvedBadge`/`pendingBadge`; approve/revoke buttons; loading, empty, error |
| `recipes/AddRecipeButton` | Fixed FAB to `/recipes/new` (admin only, gated by caller) | – | CSS Module | hover `scale(1.05)`, active `scale(0.95)` |
| `recipes/CookingSessionProvider` | Context: `{sessions, loading, isInSession, startCooking, stopCooking, clearAll, refresh}`; exports `useCookingSession`, `SessionRecipe` | `children` | – | – |
| `recipes/CookingSessionBar` | Fixed bottom bar of active recipes, shopping-list link, clear-all modal | – | CSS Module | `chip` / `chip.active`; renders `null` when empty; confirm modal |
| `recipes/RecipesView` | Composes SearchBar + RecipeList + FAB; reads admin flag from session | `initialRecipes`, `recentRecipeIds?`, `results?`, `weakResults?`, `searchQuery?`, `searchId?`, `searchContext?`, `searchError?` | CSS Module (`.searchError` only) | browse vs search-active; admin-only FAB |
| `recipes/RecipeList` | Recipe list, recently-opened band, weak-match section, click logging | `recipes?`, `weakRecipes?`, `searchQuery?`, `searchId?`, `initialRecipes?`, `recentRecipeIds?`, `searchContext?` (all optional) | CSS Module | `listItem` / `listItem.cooking`; `badge.easy/.medium/.hard`; `weakList` at opacity `0.62`; loading, error, empty |
| `recipes/SearchBar` | Search form (server action), debounced typeahead, settings launcher; inner `SearchPending()` via `useFormStatus` | `isSearchActive?`, `initialQuery?` | CSS Module | clear button only when search-active; `suggestion`/`suggestionActive`; `pending` spinner; visually-hidden real submit |
| `recipes/SearchSettings` | Modal for `autoSelectTopResult` | `isOpen`, `onClose` | CSS Module | `null` when closed; loading; saving |
| `recipes/StartCookingButton` | Toggle recipe in/out of the session | `slug` | CSS Module | `button` / `button.active` (filled olive vs outlined); label "Start cooking" / "Finish" |
| `recipes/ResetProgressButton` | Clear saved progress | `slug`, `hasProgress`, `onReset` | CSS Module | `null` when `!hasProgress`; "Resetting..." |
| `recipes/RecipeMenu` | Hamburger: edit, share, generate bilingual, delete; confirm and share dialogs | `recipeSlug`, `recipeTitle`, `recipeDescription?`, `hasBilingualData?` | CSS Module | admin-only items; `deleteItem`; confirm dialog; share dialog (copy / WhatsApp / email) |
| `recipes/RecipePageClient` | Detail shell; branches monolingual vs bilingual; owns progress state | `recipe: IRecipe` | CSS Module | bilingual (no card wrapper) vs standard (card, title, emoji divider, meta line) |
| `recipes/RecipeContent` | Parses markdown-ish content into headings/text/ingredients/steps; persists checkboxes | `slug`, `content`, `onProgressChange?`, `resetTrigger?` | CSS Module | `ingredientItem.checked`, `stepCard`/`stepDone`, dynamic `h2/h3/h4`; loading |
| `recipes/BilingualRecipeContent` | Two-column original/English ingredients and steps, vocab tooltips, legend; inner `StepWithVocab` | `title`, `language`, `bilingualData`, `cuisine?`, `servings?`, `prepTime?`, `cookTime?` | CSS Module | `ingColOrig`/`ingColEn`, `stepCellOrig`/`stepCellEn`, `checked`, `stepDone`; staggered fade-in |
| `recipes/CookingHistory` | "I cooked it today", history list, reset confirm | `recipeSlug` | CSS Module | recording spinner; collapsed/expanded (`iconExpanded` rotate 180°); error banner; confirm dialog |
| `recipes/CookingIngredients` | Consolidated shopping list, local-only checkboxes | – | CSS Module | `status: 'loading' \| 'ready' \| 'error'` plus empty, all through `.state` |
| `recipes/NewRecipeForm` | Create recipe: text / image+PDF / URL, with AI extraction | – | CSS Module | `modeButton`/`modeButtonActive`; image vs PDF preview; extract and submit spinners; error banner |
| `recipes/EditRecipeForm` | Edit recipe fields | `recipe: RecipeData` | CSS Module | submit spinner; disabled states; error banner |

Pages, for contrast, are mostly server components: `layout.tsx`, `page.tsx`,
`recipes/[slug]/page.tsx`, `recipes/[slug]/edit/page.tsx`, `recipes/new/page.tsx`,
`admin/users/page.tsx`, `cooking/ingredients/page.tsx`. The three `auth/*` pages
and `error.tsx`/`global-error.tsx` are client; `not-found.tsx` is server.

### 2.3 Composition patterns actually used

- **Provider + hook**: `AuthProvider` → `CookingSessionProvider` → children, with
  `useCookingSession()` as the only custom context hook. Mounted in
  `layout.tsx` alongside `CookingSessionBar` and `ServiceWorkerRegistrar`.
- **Server page fetches, client view renders**: `page.tsx` does the session gate,
  search, and rehydrate, then hands plain serializable props to `RecipesView`.
  Keep this split.
- **Branch-in-a-shell**: `RecipePageClient` chooses `RecipeContent` or
  `BilingualRecipeContent` and owns shared progress state above both.
- **Server action + `useFormStatus`**: `SearchBar` wraps a real `<form>` around
  `runSearchAction` with an inner `SearchPending()` for the spinner, plus a
  visually-hidden submit button so Enter works.
- **Local inner components** rather than new files for one-use pieces
  (`StepWithVocab`, `SearchPending`, `bilingualLabel`).
- No compound components, no render props, no slot APIs.

### 2.4 Naming and file organization

- One component per file, `PascalCase.tsx`, named exports (not default).
- Its stylesheet sits beside it as `PascalCase.module.css`, imported as
  `styles`.
- Grouped by domain under `src/components/<domain>/`: `recipes/`, `auth/`,
  `admin/`. Cross-cutting components sit at `src/components/` root.
- Page-level styles live next to the page as `page.module.css`.
- Class names are camelCase; variants are a second class
  (`.chip.active`, `.listItem.cooking`, `.button.active`,
  `.modeButtonActive`, `.filterActive`).
- Props interfaces are named `<Component>Props` and declared in the same file.

---

## 3. Responsive Strategy

### 3.1 Breakpoints

All media queries in the app are **`max-width`**, so the CSS is written
desktop-first and overridden downward. No `min-width` query exists anywhere, and
Tailwind's own breakpoints are never customized (the four Tailwind-styled files
use its defaults implicitly).

| Breakpoint | Files |
|---|---|
| `1024px` | `src/app/page.module.css` |
| `768px` | `src/app/page.module.css`, `RecipePageClient`, `SearchBar`, `CookingIngredients`, `NewRecipeForm`, `RecipeList`, `RecipeContent` |
| `640px` | `BilingualRecipeContent`, `CookingHistory`, `EditRecipeForm` |
| `480px` | `src/app/page.module.css`, `RecipePageClient`, `SearchBar`, `CookingIngredients`, `RecipeList`, `RecipeMenu`, `CookingSessionBar`, `RecipeContent` |

Canonical steps going forward: **`768px`** for the tablet/mobile collapse and
**`480px`** for small phones. `1024px` is used once, and `640px` is drift.

### 3.2 Layout approach

Flexbox for nav bars, chips, button rows, badge rows, and menu items; CSS Grid for
the two-column bilingual view and the ingredient/step tables. Page containers are
a centered block with a `max-width` (for example `900px` on the edit page) and
horizontal padding, and the recipe body is presented as a card on `--cream` with a
`--rule` border.

The characteristic mobile transformation is the bilingual view: at `640px` its
two-column grid collapses to stacked original-then-English blocks.

Two viewport-specific behaviors are worth naming: `CookingSessionBar` is
`position: fixed` at the bottom with safe-area padding and a `body.has-cooking-bar`
offset, and `AddRecipeButton` is a fixed FAB.

### 3.3 Device-specific variants

None at the component level. There are no `useMediaQuery` hooks, no
mobile/desktop component pairs, and no user-agent branching; every difference is
expressed in CSS.

---

## 4. Interaction & State Patterns

### 4.1 Animation

Keyframes, all locally defined (no shared animation file):

- `spin` — 360° rotation. **Defined five times** (`RecipeList`, `EditRecipeForm`,
  `NewRecipeForm`, `CookingHistory`, `RecipeMenu`) under one name with two
  different bodies (the dialog family also animates `stroke-dashoffset`).
- `searchSpin` — a sixth rotation, in `SearchBar.module.css`.
- `dash` — `stroke-dashoffset` 32 → 8 → 32, in the two form stylesheets.
- `fadeIn` — `opacity 0→1` with `translateY(4px)→0`, in
  `BilingualRecipeContent.module.css`, staggered by an inline
  `animationDelay: i * 0.05s`.

Durations in use: `0.7s`, `0.8s`, `1s`, `1.5s` for spinners; `0.15s`, `0.2s`,
`0.3s` for transitions (15 distinct declarations, inconsistently suffixed with
`ease`). Interaction transforms: `scale(1.05)`/`scale(0.95)` on the FAB,
`scale(1.1)` on remove-image, `scale(0.98)` on reset, `translateY(-1px)` on
primary buttons, `rotate(180deg)` on the history chevron.

**No `prefers-reduced-motion` handling anywhere.**

### 4.2 Loading

Three coexisting treatments: a CSS border spinner (`RecipeList` 40px,
`SearchBar` 1rem), an inline SVG circle with `strokeDasharray="32"` (four
near-identical copies in `CookingHistory`, `RecipeMenu`, `NewRecipeForm`,
`EditRecipeForm`), and plain text ("Loading recipe...", "Loading users…",
"Consolidating your ingredients…"). Buttons swap their label while busy
("Approving…", "Recording...", "Saving...", "Generating…"), with `…` and `...`
used inconsistently.

### 4.3 Empty

`RecipeList.empty` is the reference treatment: a 2px dashed `--rule` border on
`--cream`, with different copy for "no search results" and "no recipes yet".
`AdminUsersView` and `CookingIngredients` have their own. `CookingSessionBar`
renders `null` rather than an empty state, which is correct for a fixed bar.

### 4.4 Error

`RecipesView` renders `<p role="alert">` for search errors, the only `role="alert"`
in the codebase, and is the pattern to follow. Five components
(`CookingHistory`, `RecipeMenu`, `NewRecipeForm`, `EditRecipeForm`,
`AdminUsersView`) each render an icon+text banner with a different color
treatment. Two components fall back to `window.alert()`
(`SearchSettings.savePreferences`, `ResetProgressButton.handleResetClick`) and one
to `window.confirm()` (`AdminUsersView.setApproval`), while three other
destructive flows use custom modals.

Server-side: `page.tsx` catches search errors and renders them rather than
throwing, so navigation is never broken; `recipes/[slug]/page.tsx` renders an
inline "Recipe Not Found" block; `error.tsx` and `global-error.tsx` are unstyled
inline-styled fallbacks.

### 4.5 Accessibility actually present

`SearchBar` is the reference implementation and the bar every new interactive
component should clear: `role="combobox"` with `aria-expanded`,
`aria-controls="recipe-suggestions"`, `aria-autocomplete="list"`,
`aria-activedescendant`, `autoComplete="off"`; a `<ul role="listbox">` of
`<li role="option" aria-selected>`; ArrowDown/ArrowUp/Enter/Escape with
wrap-around; a visually-hidden real submit button; and
`role="status" aria-label="Searching"` on the pending spinner.

Also present:

- `SignInButton`: `aria-haspopup="menu"`, `aria-expanded`, `aria-label="Menu"`,
  `role="menu"`/`role="menuitem"`, `aria-hidden` icons, Escape and outside
  `mousedown`/`touchstart` to close.
- `CookingSessionBar`: `role="region" aria-label="Cooking session"`, per-chip
  descriptive `aria-label`s, and a real modal
  (`role="dialog" aria-modal="true" aria-labelledby`).
- `StartCookingButton`: `aria-pressed`. `AddRecipeButton`: `title` +
  `aria-label`. `RecipeMenu`: `aria-label` on trigger and close.
- All checkboxes are real `<input type="checkbox">` with `id` + `<label htmlFor>`.

Gaps, recorded as-is: `RecipeMenu`'s dropdown has no menu roles, no
`aria-expanded`, and no Escape handler, and its overlay is a click-catching
`<div>`; the modals in `SearchSettings`, `RecipeMenu`, and `CookingHistory` lack
`role="dialog"`, `aria-modal`, focus trapping, and Escape; the English ingredient
and step cells in `BilingualRecipeContent` are mouse-only click targets with no
role, `tabIndex`, or key handler; vocab tooltips rely solely on the native `title`
attribute; `RecipeMenu`'s email input uses the deprecated `onKeyPress`; there is
no skip link, no `:focus-visible` styling, and no focus style at all on buttons,
links, chips, or menu items.

---

## 5. Rules for Future UI Changes

1. **New components go in `src/components/<domain>/` as
   `PascalCase.tsx` with a named export**, plus a sibling
   `PascalCase.module.css` imported as `styles`. Declare
   `<Component>Props` in the same file.
2. **CSS Modules are the styling system for all new UI.** Do not add Tailwind
   utilities to new components, and never use inline `style` objects for layout or
   color. The Tailwind auth pages and the inline-styled edit/error pages are
   legacy.
3. **Use the `var(--token)` palette in section 1.1 for every color.** Do not
   introduce a new hex value; if you need a color the tokens do not cover, add a
   token to `globals.css` first and use it everywhere.
4. **Do not reference the Tailwind `primary`/`secondary`/`accent`/`chocolate`
   scales in new code.** `--tomato`, `--olive`, `--gold` are the brand accents.
5. **Write `var(--tomato)`, not `var(--tomato, #c0392b)`.** The hardcoded fallback
   duplicates the value into every rule and is how `--ink` acquired a wrong
   `#3B2F2F` fallback.
6. **Never use Tailwind's gray hexes** (`#e5e7eb`, `#6b7280`, `#9ca3af`,
   `#374151`, `#1f2937`, …) or loose shorthands (`#fff`, `#ddd`, `#666`) in a CSS
   Module. Warm neutrals come from `--rule`, `--cream`, `--ink`.
7. **Headings use `--font-playfair`, body uses `--font-crimson`.** Never introduce
   a sans-serif or a system font stack; monospace is only for the raw-markdown
   textareas.
8. **Recipe-body text sizes use `var(--text-recipe)`.** Do not add another
   off-grid font size; prefer an existing value from section 1.4, in `rem`.
9. **Use `rem` for spacing and type.** `px` is acceptable only for hairline
   borders and radii.
10. **New breakpoints must reuse `768px` and `480px` as `max-width` queries.** Do
    not add `640px`, and do not introduce `min-width` queries into files that are
    written desktop-first.
11. **Fixed-position UI must handle the safe area** with
    `env(safe-area-inset-*)`, as `CookingSessionBar` does, and must add its own
    body offset rather than assuming `has-cooking-bar`.
12. **Every interactive component ships all four states**: loading, empty, error,
    and ready. Use `RecipeList.empty` for empty and `role="alert"` for error.
13. **Never use `window.alert()` or `window.confirm()`.** Errors render inline as
    `role="alert"`; destructive confirmation uses a modal with
    `role="dialog" aria-modal="true" aria-labelledby`, Escape to dismiss, and
    focus handling.
14. **New interactive components must meet the `SearchBar` accessibility bar**:
    correct roles, ARIA state that reflects real state, full keyboard operation,
    and Escape to dismiss anything overlaid. A click handler on a `div` or `li`
    without a role, `tabIndex`, and key handler is not acceptable in new code.
15. **Use real form controls** (`input`, `button`, `label htmlFor`) rather than
    styled `div`s.
16. **Any new animation must be gated behind `prefers-reduced-motion`.** Reuse the
    existing `0.15s / 0.2s / 0.3s` durations and always write them with `ease`.
17. **Do not define another `spin` keyframe.** Extract the spinner into a shared
    component or a shared stylesheet before adding a sixth copy.
18. **Do not copy a dialog, form, or ingredient-box stylesheet into a new file.**
    Extract the shared block instead; four such duplications already exist.
19. **Icons stay as inline SVG in the Feather idiom** (`stroke="currentColor"`,
    24-box viewBox, `aria-hidden="true"` when decorative). Do not add an icon
    package. When the same glyph is needed a third time, extract it into a shared
    icon component.
20. **Cuisine and language emoji come from `DIVIDER_ICONS` and `LANGUAGE_UI`.** Add
    to those maps rather than hardcoding an emoji at a call site, and always keep
    a fallback.
21. **Use `next/image` for any new remote image.** Remote hosts must be added to
    `next.config.mjs`; decorative images take `alt=""`.
22. **Pages fetch, client components render.** Keep the server-page/client-view
    split and pass plain serializable props; do not move data fetching into a new
    client component when a page can do it.
23. **`manifest.ts` colors must track the tokens.** If `--cream` or the brand red
    changes, update `background_color` and `theme_color` in the same change.

---

## 6. Known UI Drift / Open Questions

1. **Three styling systems in one app.** CSS Modules (18 files), Tailwind
   utilities (`src/app/auth/signin|error|not-approved/page.tsx`,
   `components/auth/SignInButton.tsx`), and raw inline styles
   (`recipes/[slug]/edit/page.tsx`, `error.tsx`, `global-error.tsx`,
   `not-found.tsx`). The Tailwind pages are the only consumers of the Tailwind
   color scales.
2. **Two live brand palettes for the same semantics.** `#E34234` appears 47 times
   hardcoded in CSS Modules while `--tomato #c0392b` appears 25 times, sometimes
   for the identical element: `RecipeList`'s hard badge uses `--tomato`, the
   `[slug]` page's hard badge uses `#E34234`. Same split for green
   (`--olive` vs `#568203`) and gold (`--gold` vs `#F4C430`).
3. **Tokens are always written with a hardcoded fallback**
   (`var(--tomato, #c0392b)`), so the hex is duplicated app-wide, and
   `RecipePageClient.module.css .title` uses `var(--ink, #3B2F2F)` where `--ink`
   is actually `#1a1208`.
4. **Tailwind's gray ramp has leaked into CSS Modules** with no token:
   `#e5e7eb` (32×), `#f9fafb` (15×), `#6b7280` (15×), `#9ca3af` (13×),
   `#374151` (11×), `#1f2937` (8×), plus ad hoc status colors and loose
   shorthands. These cool grays clash with the warm `#7a6a52`/`#d4c5a9`
   neutrals.
5. **Two visual eras of page chrome.** `src/app/page.module.css` and
   `recipes/[slug]/page.module.css` are cream/rule/serif; `admin/users/page.module.css`
   and `recipes/new/page.module.css` are byte-identical to each other and belong
   to a different design (white-to-`#fef2f2` gradient, white sticky nav,
   `#E34234` title, `16px` card radius) with no token usage at all.
6. **Four stylesheet duplications.** `NewRecipeForm.module.css` and
   `EditRecipeForm.module.css` share roughly 200 identical lines yet break at
   different widths (768 vs 640); `RecipeMenu.module.css` and
   `CookingHistory.module.css` duplicate the whole confirm-dialog block;
   `RecipeContent.module.css` and `CookingIngredients.module.css` duplicate the
   ingredients box (the file even says "Mirrors the recipe page ingredients
   area").
7. **Breakpoint drift.** `640px` in three files against `768px` in seven for the
   same intent; `1024px` used exactly once; `page.module.css` repeats an identical
   `.nav { padding: 0.75rem 1rem }` at both `768` and `480`.
8. **Six rotation animations**, including five `spin` definitions under one name
   with two different bodies.
9. **No radius, spacing, or type scale.** 10 radius values, 67 padding
   combinations, 33 font sizes, 11 shadows, and `--text-recipe` as the only sizing
   token, used in three files.
10. **Mixed units by component family.** The editorial components are `rem`; the
    dialog/menu family (`RecipeMenu`, `CookingHistory`) is `px`
    (`padding: 24px`, `font-size: 14px`, `gap: 12px`).
11. **Focus is largely missing.** The `0 0 0 3px rgba(227,66,52,.1)` ring is
    copy-pasted into three files and covers only text inputs; buttons, links,
    chips, and menu items have no focus style, there is no `:focus-visible`
    anywhere, and `.vocab:focus` sets `outline: none` with only a background
    change.
12. **No `prefers-reduced-motion` and no `prefers-color-scheme`.**
13. **Inconsistent destructive-action UX**: native `confirm()` in
    `AdminUsersView` against custom modals in `RecipeMenu`, `CookingHistory`, and
    `CookingSessionBar`; `alert()` in two components against inline banners in
    five, with five different banner treatments.
14. **`manifest.ts` `background_color: #FFF8DC` matches no CSS token**, so the PWA
    splash screen differs from `--cream #faf6ef`.
15. `.bilingualContent` in `RecipePageClient.module.css` is an intentionally
    empty rule: the class is applied in markup, so it must exist for
    `styles.bilingualContent` to resolve, and the comment records that the
    bilingual view owns its own wrapper. Leave it. (The genuinely dead
    `.features`/`.featureCard` rules and the unused `recipeLanguage` prop have
    been removed.)
16. **Tailwind `fontFamily.sans` maps to a serif**, so `font-sans` silently
    renders Crimson.
17. **Raw `<img>` for avatars** in `SignInButton` and `AdminUsersView` despite
    `lh3.googleusercontent.com` being configured in `next.config.mjs` for
    `next/image`.
18. **`Suspense` fallbacks duplicate their card markup** in
    `auth/signin/page.tsx` and `auth/error/page.tsx`.

### Open questions

- Should the four Tailwind color scales be deleted and the auth pages plus
  `SignInButton` converted to CSS Modules and tokens, or is Tailwind meant to stay
  for auth chrome?
- Are `admin/users` and `recipes/new` intended to keep their separate visual
  style, or should they be brought onto the cookbook palette?
- Is dark mode wanted? Nothing in the code anticipates it, and the current tokens
  are primitives with no semantic layer to swap.
- Should `error.tsx`, `global-error.tsx`, `not-found.tsx`, and the edit page get
  real brand styling?
