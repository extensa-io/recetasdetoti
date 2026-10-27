# Las Recetas de Toti

A Google-authenticated recipe cookbook for family and friends. Anyone with a Google account can browse, search, cook, and share recipes; recipe creation and other administrative actions are restricted to designated admins.

## Features

- Import recipes from pasted text, images, PDFs, or URLs with Anthropic-assisted extraction and formatting
- Hybrid full-text and vector search using VoyageAI embeddings and MongoDB Atlas Search, with Atlas reranking when available
- Bilingual recipe views for supported languages
- Interactive ingredient and step progress, cooking history, cooking sessions, and a consolidated ingredients list
- Admin-only recipe creation, editing, and user directory
- Installable PWA and Android Trusted Web Activity (TWA)

## Stack

- Next.js App Router, React, TypeScript
- MongoDB Atlas with the MongoDB Node.js driver (no ORM)
- NextAuth with Google OAuth and database-backed sessions
- Anthropic Claude, VoyageAI, MongoDB Atlas Search/Vector Search
- CSS Modules for the cookbook UI; Tailwind remains in legacy auth UI
- Vercel deployment

## Requirements

- Node.js version specified in `.nvmrc` and npm
- MongoDB (Atlas for production search; Atlas Local is available through Docker for development)
- Google OAuth credentials
- Anthropic API key
- VoyageAI API key for hybrid search

## Local development

1. Install dependencies and configure environment variables:

   ```bash
   npm install
   cp .env.example .env
   ```

2. Set the credentials in `.env`. At minimum, configure `MONGODB_URI`, Google OAuth credentials, `NEXTAUTH_SECRET`, and `ANTHROPIC_API_KEY`. Set `VOYAGE_API_KEY` to enable search. See `.env.example` and `CONTEXT.md` §7.3 for details.

3. Start the app:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000). For the Docker-based stack, configure the required Google and API credentials, then run `npm run docker`.

4. Any Google account can sign in. To grant admin capabilities, first sign in using the email hardcoded in `scripts/setup-admin.ts`, then run `npm run setup-admin` against the same database. The script grants admin status to that configured account; it does not grant admin access to arbitrary users.

## Useful commands

```bash
npm run dev
npm run docker
npm run build
npm run start
npm run typecheck
npm run lint
npm test -- --run
npm run test:watch
npm run test:coverage
npm run setup-admin
npm run eval-search
npx tsx --env-file=.env scripts/create-atlas-indexes.ts
```

Search/embedding maintenance and evaluation scripts are documented in `CONTEXT.md` §7.1. Search evaluation requires the configured external services and the relevant Atlas indexes. Atlas index creation is run directly with `npx tsx --env-file=.env scripts/create-atlas-indexes.ts`; it is not an npm script.

## Deployment and operations

- [Vercel deployment guide](docs/DEPLOYMENT.md)
- [Atlas Search and Vector Search indexes](docs/ATLAS_SEARCH.md)
- [Testing conventions](docs/TESTING.md)
- [Android TWA build and signing](docs/ANDROID_APP.md)

See [CONTEXT.md](CONTEXT.md) for the full architecture, data model, authentication rules, endpoint inventory, environment variables, and maintenance procedures. UI rules live in [.specs/DESIGN.md](.specs/DESIGN.md). Contributor instructions, including agent-neutral coding guidance, are in [AGENTS.md](AGENTS.md). `CLAUDE.md` is retained only as a compatibility pointer.

## License

A license file is not currently included. The former README's MIT claim was not backed by a repository license document; add a `LICENSE` file with the intended terms before redistributing this project.

