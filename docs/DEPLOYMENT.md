# Deployment

The application deploys as a Next.js App Router project on Vercel and uses MongoDB Atlas. Production search requires Atlas Search and Vector Search indexes. A local MongoDB or Atlas Local environment is useful for development but does not fully reproduce the production search path.

## Prerequisites

For the full environment-variable inventory and exact optional/feature requirements, see [CONTEXT.md](../CONTEXT.md) §7.3 and `.env.example`.

- Vercel project connected to this repository
- MongoDB Atlas cluster and database user with access to the application database
- Google OAuth web-client credentials
- Anthropic API key for recipe import, formatting, translation, and AI features
- VoyageAI API key for query embeddings and embedding maintenance
- Atlas Search and Vector Search indexes on the `recipes` collection

## Configure Google OAuth

Create a Google OAuth **Web application** client. Add the production site origin as an authorized JavaScript origin and this exact authorized redirect URI:

```text
https://YOUR_DOMAIN/api/auth/callback/google
```

For local development, also authorize `http://localhost:3000` and:

```text
http://localhost:3000/api/auth/callback/google
```

Set the client ID and secret as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Any Google account with an email can sign in. Only explicitly designated admins can create, edit, or delete recipes and access admin tools.

## Configure Vercel

Keep the Vercel project root at the repository root (the directory containing `package.json`). Vercel should detect the Next.js framework. The build command is `npm run build`; no custom output directory is needed.

Configure the following variables in the Vercel environments where the app will run:

| Variable | Required | Purpose |
|---|---:|---|
| `MONGODB_URI` | Yes | Atlas connection string |
| `MONGODB_DATABASE` | Yes | Database name (commonly `recetas-de-toti`) |
| `GOOGLE_CLIENT_ID` | Yes | Google OAuth web-client ID |
| `GOOGLE_CLIENT_SECRET` | Yes | Google OAuth web-client secret |
| `NEXTAUTH_SECRET` | Yes | Strong, unique session secret; generate with `openssl rand -base64 32` |
| `NEXTAUTH_URL` | Recommended | Canonical app URL, e.g. `https://www.example.com`; also fallback origin for share links |
| `ANTHROPIC_API_KEY` | For AI features | Anthropic API key; required by recipe/AI routes that construct the client |
| `VOYAGE_API_KEY` | For search/embedding work | VoyageAI key for query embeddings and recipe embedding maintenance |
| `NEXT_PUBLIC_API_URL` | Optional | Public origin used to build share links; email sharing falls back to `NEXTAUTH_URL` if omitted |
| `BREVO_API_KEY` | For email sharing | Brevo API key; without it, email sharing is unavailable |
| `BREVO_SENDER_EMAIL` | Optional | Sender address verified with Brevo; defaults to the configured project sender |
| `BREVO_SENDER_NAME` | Optional | Display name for share emails |

Do not configure `NODE_ENV`, `API_PORT`, `API_HOST`, `RATE_LIMIT_TTL`, or `RATE_LIMIT_MAX` as application settings; runtime code does not read them as configuration. Keep secrets out of source control.

Configure Atlas network access so the Vercel deployment can connect. Outbound IP availability depends on the Vercel plan and configuration. If broad Atlas network access is used, mitigate with a strong database password, least-privilege database roles, and careful secret handling.

## Create Atlas indexes

From the repository root, with `.env` configured to point at the intended database, run:

```bash
npx tsx --env-file=.env scripts/create-atlas-indexes.ts
```

This script creates or updates `recipe_search_index` and creates `recipe_vector_index` using the dimension constant in `src/server/services/embedding.service.ts`. It does not re-embed recipes or repair an existing vector index with stale dimensions. Index builds are asynchronous: confirm both report ready in Atlas before evaluating search. See [ATLAS_SEARCH.md](ATLAS_SEARCH.md) for current mappings and behavior.

If recipe vectors need to be regenerated because the embedding model, card, or dimension changed, inspect the dry-run and rebuild behavior documented in `scripts/reembed-recipes.ts` and `CONTEXT.md` §§7.1–8. Take and verify a database backup before the production write: the script does not make one. A full re-embed calls Voyage for every recipe and drops/recreates the vector index after successful embedding updates; search is degraded during index rebuilding. Do not run it casually against production.

## Grant admin access

All Google accounts can sign in. The admin email is hardcoded in `scripts/setup-admin.ts`. Sign in to the app using that account, then run `npm run setup-admin` against the same database by setting `MONGODB_URI` and `MONGODB_DATABASE` in the script environment. The script grants admin capability to that configured account; it does not grant admin to other accounts. If the user does not exist yet, the script explains Google sign-in will create the user and exits successfully; sign in first, then rerun it.

## Deploy and verify

Deploy through the connected Vercel project or the Vercel CLI. Create a new deployment after changing environment variables so functions use the updated configuration.

1. Visit `/api/health`; it returns a JSON status of `ok`. This is a liveness response, not a dependency-health check.
2. Sign in with Google using both a regular account and the designated admin account.
3. Confirm regular users can browse/search and open recipes but cannot use admin-only recipe management.
4. Confirm the admin can create or edit a recipe.
5. Verify both Atlas indexes are ready and test hybrid search. Evaluate relevance on an Atlas environment where production reranking is available.
6. If email sharing is configured, send a test email and verify the Brevo sender/domain setup.

## Custom domains and Android TWA

After attaching a custom domain in Vercel, set `NEXTAUTH_URL` and, when used, `NEXT_PUBLIC_API_URL` to the canonical HTTPS origin. Add the matching Google OAuth callback URL above. The Android TWA uses the deployed origin; see [ANDROID_APP.md](ANDROID_APP.md) for package ID, Digital Asset Links, and signing details.

## Operational notes

- `npm run docker` starts Atlas Local, the development app, and Mongo Express. Atlas-only capabilities, particularly `$rerank`, may be unavailable; relevance can differ from production. Compose does not pass every optional external service key—configure the relevant environment if you need those integrations locally.
- Rate limits and search caches are in-memory and per serverless instance, not globally coordinated.
- See `CONTEXT.md` for full endpoint behavior, environment variables, index scripts, and maintenance safety notes.
