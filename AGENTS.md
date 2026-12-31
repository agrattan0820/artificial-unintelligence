# AGENTS.md

This file provides guidance to Codex (Codex.ai/code) when working with code in this repository.

## Build and Development Commands

This is a pnpm monorepo managed by Turborepo (Node 24.14.1, pnpm 11.6.0).

```bash
# Install all dependencies
pnpm install

# Run all apps in development mode
pnpm dev

# Build all apps
pnpm build

# Lint all apps (fails on ESLint errors and warnings)
pnpm lint

# Typecheck every workspace
pnpm typecheck

# Run tests (server only)
pnpm test

# Detect unused files, exports, and dependencies
pnpm knip

# Detect unused production files, exports, and dependencies
pnpm knip:prod

# Audit production dependencies
pnpm audit --prod --audit-level=high
```

### Required checks before opening a PR

Run every command below and make sure it exits cleanly:

```bash
pnpm lint
pnpm typecheck
pnpm knip
pnpm knip:prod
pnpm audit --prod --audit-level=high
pnpm build
pnpm test
```

### App-Specific Commands

**Client (apps/client):**

```bash
pnpm --filter client dev       # Next.js dev server (port 3000)
pnpm --filter client build     # Production build
pnpm --filter client lint      # next typegen + Prettier check + ESLint (--max-warnings 0)
pnpm --filter client typecheck # next typegen && tsc --noEmit
pnpm --filter client test:e2e  # Playwright E2E tests
```

**Server (apps/server):**

```bash
pnpm --filter server dev       # tsx watch dev server (port 8080)
pnpm --filter server build     # esbuild bundle to dist/
pnpm --filter server lint      # Prettier check + ESLint (--max-warnings 0)
pnpm --filter server typecheck # tsc --noEmit
pnpm --filter server test      # Vitest unit tests
```

**Database (packages/database):**

```bash
pnpm --filter database build          # TypeScript compile
pnpm --filter database lint           # Prettier check + ESLint (--max-warnings 0)
pnpm --filter database typecheck      # tsc --noEmit
pnpm --filter database db:migrate:run # Run migrations
pnpm --filter database db:seed        # Seed the database
```

## Architecture Overview

**Artificial Unintelligence** is an online multiplayer party game where players compete to create the funniest AI-generated images in response to prompts. Think Quiplash but with AI images.

### Monorepo Structure

- `apps/client` - Next.js 16 frontend (React 19, Tailwind CSS 4)
- `apps/server` - Express 5 backend with Socket.io for real-time communication
- `packages/database` - Shared Drizzle ORM schema and PostgreSQL connection
- `packages/eslint-config-custom` - Shared ESLint configuration
- `packages/tsconfig` - Shared TypeScript configuration

### Key Technologies

- **Real-time**: Socket.io for WebSocket communication between client and server
- **State Machine**: XState v5 manages client-side game state flow (`apps/client/src/components/game/game-machine.tsx`)
- **Database**: PostgreSQL with Drizzle ORM
- **Auth**: NextAuth v4 with Google OAuth
- **AI Images**: Replicate API for image generation
- **Caching**: Redis for session caching and rate limiting

### Game Flow

The game state machine (`game-machine.tsx`) controls the UI flow:

1. `connectingToMainframe` → `connectionEstablished` → `prompt` (generation phase)
2. `promptSubmitted` → `promptDone` → `faceOff` → `faceOffResults` (voting phase)
3. Repeats for 3 rounds, then `winnerLeadUp` → `winner` → `leaderboard`

### Server Architecture

- `src/handlers/` - Socket.io event handlers (connection, room, game, generation, vote)
- `src/services/` - Business logic layer
- `src/controllers/` - HTTP request handlers
- `src/routes/` - Express route definitions
- `src/middleware/` - Auth middleware for both HTTP and WebSocket

### Database Schema (packages/database/schema.ts)

Core tables: `users`, `rooms`, `games`, `questions`, `generations`, `votes`

- Users join rooms, rooms host games
- Games have multiple rounds with questions assigned to player pairs
- Players submit generations (AI images) for questions
- Other players vote on generations in face-offs

## Database migrations

Never hand-write migration SQL, snapshots, or journal entries. Schema changes come from `pnpm drizzle-kit generate --name <name>`, data-only migrations from `drizzle-kit generate --custom --name <name>`, and applied migrations 0000+ are never edited. CI enforces this.

## Environment Variables

**Server (.env):**

- `PORT`, `DATABASE_URL`, `OPENAI_API_KEY`, `REPLICATE_API_TOKEN`, `REDIS_URL`

**Client (.env.local):**

- `NEXT_PUBLIC_API_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OPENAI_API_KEY`
