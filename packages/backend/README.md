# @finance-owl/backend

NestJS 11 API server for Finance Owl.

## Running

```bash
# From repository root
bun run --filter @finance-owl/backend dev     # Start with hot reload
bun run --filter @finance-owl/backend build   # Production build
bun run --filter @finance-owl/backend start   # Start production build
```

Requires PostgreSQL and Redis. Start them with `docker compose up -d postgres redis` from the repo root.

## Environment Variables

| Variable             | Required | Description                          |
| -------------------- | -------- | ------------------------------------ |
| `DATABASE_URL`       | Yes      | PostgreSQL connection string         |
| `JWT_SECRET`         | Yes      | Secret for signing access tokens     |
| `JWT_REFRESH_SECRET` | Yes      | Secret for signing refresh tokens    |
| `ENCRYPTION_KEY`     | Yes      | Key for field-level encryption       |
| `REDIS_URL`          | Yes      | Redis connection string              |
| `PORT`               | No       | Server port (default: 4000)          |
| `PLAID_CLIENT_ID`    | No       | Plaid API client ID                  |
| `PLAID_SECRET`       | No       | Plaid API secret                     |
| `PLAID_ENV`          | No       | Plaid environment (default: sandbox) |

## Module Overview

### Banking and Accounts

- **accounts** -- financial account CRUD (checking, savings, credit, investment) and net worth
- **transactions** -- transaction records, splits, filtering, and search
- **bank-sync** -- Plaid linking and scheduled synchronization
- **import** -- CSV/OFX transaction import
- **categories** -- categories, rules, and automatic categorization

### Budgeting and Bills

- **budgets** -- budgets, periods, rollover, and adaptive suggestions
- **subscriptions** -- recurring charge detection, upcoming bills, and cancellation guides
- **savings-goals** -- savings goals and contributions

### Accounts and Sharing

- **auth** -- JWT authentication, TOTP, WebAuthn/passkeys
- **users** -- user profile management
- **account-deletion** -- deletion requests with a 14-day grace period
- **households** -- household members and shared accounts
- **billing** -- Stripe subscription management
- **support** -- support tickets

### Platform

- **notifications** -- in-app and email notifications, and their preferences
- **email** -- transactional email via Nodemailer
- **jobs** -- BullMQ queues and schedules
- **audit** -- audit trail logging
- **observability** -- Sentry integration, structured logging
- **health** -- health check endpoints (`/api/health`)

## Database

PostgreSQL 16 with Drizzle ORM. Schema files are in `src/database/schema/`.

```bash
bun run --filter @finance-owl/backend db:generate   # Generate migration after schema change
bun run --filter @finance-owl/backend db:migrate    # Apply migrations
bun run --filter @finance-owl/backend db:studio     # Open Drizzle Studio
bun run --filter @finance-owl/backend db:seed       # Seed with sample data
bun run --filter @finance-owl/backend db:reset      # Reset database
```

## Testing

```bash
bun run --filter @finance-owl/backend test              # Unit tests (Vitest)
bun run --filter @finance-owl/backend test:integration  # Integration tests
bun run --filter @finance-owl/backend test:e2e          # End-to-end tests
```

## API Documentation

Swagger UI is available at `/api/docs` when the server is running (powered by `@nestjs/swagger`).
