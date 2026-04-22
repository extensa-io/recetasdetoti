# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Las Recetas de Toti is an advanced recipe management web application showcasing modern AI techniques including:
- Full-text search (MongoDB Atlas Search)
- Vector search (MongoDB Atlas Vector Search)
- RAG (Retrieval-Augmented Generation) with Anthropic Claude
- AI Agent features for cooking assistance

## Tech Stack

- **Framework**: Next.js 14 with TypeScript (Full-stack)
- **Database**: MongoDB Atlas Local (with vector search capabilities)
- **AI**: Anthropic Claude API
- **Styling**: Tailwind CSS with Spanish/Latin-inspired color palette
- **Authentication**: JWT with jose library
- **Container**: Docker & Docker Compose

## Commands

### Development
```bash
# Install dependencies
npm install

# Run locally
npm run dev              # Next.js app on http://localhost:3000

# Run with Docker
npm run docker           # Full stack with MongoDB
# OR
docker-compose up

# Access MongoDB UI
# http://localhost:8081 (Mongo Express)
```

### Build & Test
```bash
# Build for production
npm run build

# Run tests (all tests live in /tests, never in /src)
npm test

# Type checking
npm run typecheck

# Linting
npm run lint
```

## Architecture

### Full-Stack Next.js Structure
- `src/app/` - App Router with pages and API routes
- `src/lib/` - Shared utilities (MongoDB, Auth, Anthropic)
- `src/types/` - TypeScript type definitions

### API Routes (Next.js Route Handlers)
- `src/app/api/health/` - Health check endpoint
- `src/app/api/auth/` - Authentication (login, register)
- `src/app/api/recipes/` - Recipe CRUD and search
- `src/app/api/ai/chat/` - Anthropic Claude integration for RAG
- `src/app/api/search/vector/` - Vector similarity search

### Database Collections
- `recipes` - Main recipe collection with text indexing
- `users` - User authentication and preferences
- Future: Recipe embeddings for vector search

### Key Files
- `src/lib/mongodb.ts` - MongoDB connection with connection pooling
- `src/lib/auth.ts` - JWT authentication utilities
- `src/lib/anthropic.ts` - Anthropic Claude API integration
- `src/types/index.ts` - Application type definitions

## Environment Variables

Key variables defined in `.env` (copy from `.env.example`):
- `ANTHROPIC_API_KEY` - Required for AI features
- `JWT_SECRET` - For authentication
- `MONGODB_URI` - MongoDB connection (default: mongodb://mongodb:27017/recetas-de-toti)
- `MONGODB_DATABASE` - Database name

## Docker Services

- `mongodb` - MongoDB Atlas Local on port 27017
- `app` - Next.js full-stack app on port 3000
- `mongo-express` - MongoDB UI on port 8081

## Design System

Spanish/Latin-inspired color palette:
- Primary: Paprika Red (#E34234)
- Secondary: Saffron Yellow (#F4C430)
- Accent: Avocado Green (#568203)
- Dark: Dark Chocolate (#3B2F2F)

## Deployment

Perfect for Vercel deployment:
- Single Next.js app with API routes
- No separate backend required
- MongoDB Atlas for production database
- Environment variables configured in Vercel dashboard

## Important Conventions

- All AI/LLM features use Anthropic Claude 
- MongoDB handles all data persistence including vectors (no separate vector DB)
- TypeScript strict mode enabled
- Recipe text files in `/assets/txt/` for initial seeding
- API responses follow consistent `{ success, data, error }` format