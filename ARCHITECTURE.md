# Architecture Overview

This document describes the high-level architecture of Finance Owl.

## System Diagram

```
                         +------------------+
                         |     Caddy        |
                         |  (reverse proxy) |
                         +--------+---------+
                                  |
                    +-------------+-------------+
                    |                           |
             +------+------+           +-------+-------+
             |   Frontend  |           |    Backend     |
             |  SvelteKit  |           |    NestJS      |
             |  :3000      |           |    :4000       |
             +------+------+           +---+---+---+---+
                    |                      |   |   |
                    |              +-------+   |   +-------+
                    |              |            |           |
               +----+----+   +----+----+  +----+----+ +----+----+
               | Shared  |   |Postgres |  |  Redis  | | Ollama  |
               | format, |   |   16    |  |    7    | | ChromaDB|
               | plans   |   +---------+  +---------+ +---------+
               +---------+

             +-------------+           +----------------+
             |   Mobile    |           |   Watch App    |
             | Expo / RN   |---------->|  (Apple Watch) |
             +-------------+           +----------------+
```

All clients communicate with the backend over REST (JSON). The mobile app connects to the same backend API as the web frontend.

## Backend Architecture

### NestJS Module Organization

The backend is organized into NestJS modules under `packages/backend/src/modules/`. Each module encapsulates a domain concern with its own controller, service, and tests.

**Core domains:**

| Category  | Modules                                                                         |
| --------- | ------------------------------------------------------------------------------- |
| Banking   | `accounts`, `transactions`, `bank-sync`, `import`, `categories`                 |
| Budgeting | `budgets`, `subscriptions`, `savings-goals`                                     |
| Auth      | `auth`, `users`, `account-deletion`                                             |
| Billing   | `billing` (Stripe integration)                                                  |
| Sharing   | `households`                                                                    |
| Platform  | `notifications`, `email`, `jobs`, `support`, `audit`, `observability`, `health` |

39 more modules (investments, credit, AI, tax and others) were removed in #55, and the frontend pages that called them in #197. `packages/frontend/src/lib/server/api-routes.test.ts` fails when the web or mobile app calls a route no controller defines.

### Common Infrastructure

`packages/backend/src/common/` provides cross-cutting concerns:

- **Guards** -- JWT auth, role-based access, rate limiting (`@nestjs/throttler`)
- **Interceptors** -- response transformation, caching
- **Filters** -- global exception handling, Sentry error reporting
- **Pipes** -- global `ValidationPipe` (class-validator DTOs)
- **Middleware** -- Helmet security headers, request logging
- **Crypto** -- field-level encryption utilities
- **Cache** -- Redis-backed caching layer

### Request Pipeline

```
Request --> Helmet Middleware --> Rate Limiter --> Auth Guard --> Validation Pipe
        --> Controller --> Service --> Drizzle ORM --> PostgreSQL
        --> Response Interceptor --> Client
```

Background work (bank syncs, notifications, report generation) is processed through **BullMQ** job queues backed by Redis.

### Database

PostgreSQL 16 with Drizzle ORM. Schema files live in `packages/backend/src/database/schema/`:

- `users.ts` -- user accounts, credentials, preferences
- `accounts.ts` -- financial accounts (checking, savings, credit, investment)
- `transactions.ts` -- transaction records with category assignments
- `budgets.ts` -- budget definitions and tracking periods
- `categories.ts` -- transaction categories (system defaults and user-defined)
- `investments.ts` -- portfolio holdings and performance data
- `households.ts` -- multi-user household groupings
- `audit.ts` -- audit trail for sensitive operations

Migrations are managed with `drizzle-kit`. Run `db:generate` after schema changes and `db:migrate` to apply.

### Authentication Flow

1. **Registration** -- email/password with Argon2 hashing; optional TOTP or WebAuthn enrollment
2. **Login** -- credentials verified, JWT access token (short-lived) + refresh token issued
3. **Token refresh** -- refresh tokens are rotated on each use
4. **2FA** -- TOTP (`otplib`) or WebAuthn/passkeys (`@simplewebauthn/server`) as second factor
5. **Session management** -- refresh tokens tracked in Redis for revocation

JWTs are signed with `jose`. Access tokens contain user ID, tenant, and role claims.

## Frontend Architecture

### SvelteKit Routing

The frontend uses SvelteKit 3 with file-based routing. Routes are organized under `src/routes/`:

- `(app)/` -- authenticated application routes (dashboard, accounts, transactions, etc.)
- `auth/` -- login, register, password reset
- `onboarding/` -- new user setup wizard
- `api/` -- SvelteKit API routes that proxy to the backend

Every page under `(app)/` is backed by a live backend module or, like the calculators, needs none. `src/routes/links.test.ts` fails when a link opens a page that does not exist.

### State Management

- **SvelteKit load functions** handle server-side data fetching
- **Svelte 5 runes** (`$state`, `$derived`) for reactive component state
- **Chart.js** for financial data visualization

### Styling

TailwindCSS 4 with the `@tailwindcss/forms` and `@tailwindcss/typography` plugins. The Vite plugin (`@tailwindcss/vite`) handles build-time processing.

## Mobile Architecture

The mobile app uses Expo SDK 58 with React Native 0.88 (New Architecture), React 19 and Expo Router for file-based navigation. Key libraries:

- **Zustand** for state management
- **expo-secure-store** for secure credential storage
- **react-native-reanimated** for animations

The watch companion app (`packages/watch/`) provides at-a-glance financial summaries on Apple Watch.

## Shared Package

`packages/shared/` holds the TypeScript the frontend and backend both import. It has no request or response validation schemas; each API's input rules live in its backend DTOs.

- `format.ts` -- currency, number and date formatting
- `plans.ts` -- plan tiers, prices and feature limits
- `sentry-scrub.ts` -- the Sentry event scrubber used by both apps
- `pagination.ts` -- the `{ data, meta }` pagination envelope (`paginate`)
- `constants.ts` -- default currency and locale

## Infrastructure

### Docker Compose Services

| Service    | Image              | Port   | Purpose                      |
| ---------- | ------------------ | ------ | ---------------------------- |
| `caddy`    | caddy:2-alpine     | 80/443 | Reverse proxy, automatic TLS |
| `frontend` | Custom             | 3000   | SvelteKit app                |
| `backend`  | Custom             | 4000   | NestJS API                   |
| `postgres` | postgres:16-alpine | 5432   | Primary database             |
| `redis`    | redis:7-alpine     | 6379   | Cache, sessions, job queues  |
| `ollama`   | ollama/ollama      | 11434  | Local LLM inference          |
| `chromadb` | chromadb/chroma    | 8000   | Vector database              |

### CI/CD

GitHub Actions workflows handle:

- Linting, type-checking, and testing on every PR (`ci.yml`)
- Security scanning: CodeQL, Semgrep, Trivy, Gitleaks, TruffleHog, OSV
- Deployments are not run from Actions: the frontend deploys through the Vercel Git integration (production branch `main`, root `packages/frontend`)
- Automated releases via Release Please (`org-release-please.yml`)

## Key Design Decisions

1. **Self-hosted first** -- all services can run on a single machine via Docker Compose. No mandatory cloud dependencies.
2. **Drizzle over Prisma** -- Drizzle was chosen for its SQL-like query builder, lighter runtime, and better TypeScript inference.
3. **One shared package for cross-app code** -- formatting, plan definitions, the Sentry scrubber and the pagination envelope live in `packages/shared`, so the frontend and backend cannot drift on them.
4. **Modular monolith** -- NestJS modules provide clear domain boundaries while keeping deployment simple as a single service.
5. **Field-level encryption** -- sensitive financial data is encrypted at rest using the application-layer `ENCRYPTION_KEY`, independent of database-level encryption.
6. **Multi-tenant households** -- users can belong to shared households, enabling family finance management with granular permissions.
