# Las Recetas de Toti

AI-powered recipe management application, featuring full-text search, semantic search, and intelligent cooking assistance.

## Features

- **AI-Powered Recipe Creation**: Extract recipes from images using Claude Vision API
- **Smart Search**: Full-text and semantic search powered by MongoDB Atlas and Voyage AI
- **Interactive Cooking**: Track ingredient and step completion while cooking
- **Cooking History**: Keep track of when you've made each recipe
- **Recipe Editing**: Edit recipes with live markdown preview
- **User Authentication**: Secure Google OAuth authentication
- **Admin Features**: Create and manage recipes (admin-only)
- **Responsive Design**: Mobile-first design that works on all devices
- **Installable App**: PWA installable from the browser and packaged as an Android app (TWA)

## Tech Stack

- **Framework**: [Next.js 16](https://nextjs.org/) with App Router (Turbopack)
- **Language**: TypeScript
- **Database**: MongoDB Atlas (with vector search)
- **AI/ML**:
  - [Anthropic Claude](https://www.anthropic.com/) (recipe extraction, formatting, translation)
  - [Voyage AI](https://www.voyageai.com/) (embeddings for semantic search)
- **Authentication**: NextAuth.js with Google OAuth
- **Styling**: Tailwind CSS with custom color palette
- **Deployment**: Vercel (serverless)

## Prerequisites

- Node.js 20 (see `.nvmrc`) and npm
- MongoDB Atlas account (free tier available)
- Anthropic API key
- Voyage AI API key
- Google OAuth credentials (for authentication)

## Getting Started

### 1. Clone the repository

```bash
git clone <repository-url>
cd recetasdetoti
```

### 2. Install dependencies

```bash
npm install
```

### 3. Set up environment variables

Copy `.env.example` to `.env` and fill in your credentials:

```bash
cp .env.example .env
```

Required environment variables:
- `MONGODB_URI` - MongoDB connection string
- `ANTHROPIC_API_KEY` - Anthropic API key
- `VOYAGE_API_KEY` - Voyage AI API key
- `GOOGLE_CLIENT_ID` - Google OAuth client ID
- `GOOGLE_CLIENT_SECRET` - Google OAuth client secret
- `NEXTAUTH_SECRET` - Generated secret for NextAuth

See `.env.example` for detailed instructions.

### 4. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the application.

### 5. Set up admin user

After signing in with Google for the first time, run:

```bash
npm run setup-admin
```

This will grant admin privileges to the email specified in `scripts/setup-admin.ts`.

## Available Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm start` - Start production server
- `npm run lint` - Run ESLint
- `npm run typecheck` - Run TypeScript type checking
- `npm run docker` - Start with Docker Compose
- `npm run setup-admin` - Set up admin user

## Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for detailed instructions on deploying to Vercel.

### Quick Deploy to Vercel

1. Push your code to GitHub
2. Import your repository on [Vercel](https://vercel.com)
3. Add environment variables in Vercel dashboard
4. Deploy!

## Android App

The app is an installable PWA and can be packaged as an Android app using a
**Trusted Web Activity (TWA)**, which wraps the live site (https://www.recetasdetoti.com)
in a full-screen Chrome container. Google OAuth and the native camera both work, and
deploying to Vercel updates the app automatically.

See [docs/ANDROID_APP.md](./docs/ANDROID_APP.md) for the full build, signing, and
sideload instructions.

## Project Structure

```
recetasdetoti/
├── src/
│   ├── app/              # Next.js App Router pages and API routes
│   │   ├── api/          # API endpoints
│   │   ├── auth/         # Authentication pages
│   │   └── recipes/      # Recipe pages
│   ├── components/       # React components
│   ├── lib/              # Utilities and configurations
│   ├── server/           # Server-side code (models, services)
│   └── types/            # TypeScript type definitions
├── scripts/              # Utility scripts
├── public/               # Static assets (PWA manifest icons, sw.js, assetlinks.json)
├── docs/                 # Guides (ANDROID_APP.md, ATLAS_SEARCH.md)
├── DEPLOYMENT.md         # Deployment guide
└── CLAUDE.md             # AI assistant instructions
```

## Key Features Explained

### Recipe Creation from Images

Upload photos of cookbook pages, and Claude Vision will extract the recipe text automatically. The AI handles:
- Text extraction (OCR) from printed or handwritten recipes
- Multi-page recipe support
- Language detection and translation
- Recipe formatting and structuring

### Semantic Search

Find recipes by meaning, not just keywords:
- "comfort food for cold weather" → finds soups, stews, casseroles
- "quick weeknight dinner" → finds 30-minute recipes
- "healthy breakfast" → finds nutritious morning recipes

Powered by Voyage AI embeddings and MongoDB Atlas Vector Search.

### Interactive Cooking Mode

- Check off ingredients as you gather them
- Mark steps as complete while cooking
- Track your cooking history
- Resume where you left off

## Security

- All API routes are protected with authentication
- Admin routes require admin authorization
- Environment variables for sensitive data
- JWT-based session management

## Contributing

This is a personal project, but suggestions and feedback are welcome!

## License

MIT

---

**Las Recetas de Toti** - Making cooking easier with AI ✨



