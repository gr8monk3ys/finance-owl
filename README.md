# Finance Owl

Privacy-first, self-hosted personal finance manager.

Finance Owl gives you complete control over your financial data. Track accounts, transactions, budgets, subscriptions and savings goals on your own infrastructure.

## Key Features

- **Bank sync** via Plaid -- automatically import transactions from 12,000+ institutions
- **Budgets** with rollover, alert thresholds and suggestions from past spending
- **Subscriptions and bills** detected from transaction history, with email reminders
- **Savings goals** with contributions
- **Households** that share the accounts each member chooses
- **CSV import** and categorization rules
- **Calculators** for mortgages, refinancing, amortization, savings, net worth and debt-to-income
- **Mobile app companion** (iOS/Android)
- **End-to-end encryption** for sensitive fields; WebAuthn/passkey and TOTP 2FA

## Tech Stack

| Layer          | Technology                                             |
| -------------- | ------------------------------------------------------ |
| Backend        | NestJS 11, Drizzle ORM, PostgreSQL 16, Redis 7, BullMQ |
| Frontend       | SvelteKit 3, Svelte 5, TailwindCSS 4, Chart.js         |
| Mobile         | Expo 58, React Native 0.88, Zustand                    |
| Shared         | Formatting, plans, Sentry scrubbing, TypeScript        |
| Integrations   | Plaid (banking), Stripe (billing), Sentry (monitoring) |
| Infrastructure | Caddy (reverse proxy/TLS), Docker Compose              |
| Monorepo       | Bun workspaces, Turborepo                              |

## Quick Start

### Prerequisites

- [Bun](https://bun.sh/) >= 1.4
- [Node.js](https://nodejs.org/) 24 (frontend build)
- [Docker](https://www.docker.com/) and Docker Compose

### Local Development

```bash
# Clone the repository
git clone https://github.com/gr8monk3ys/finance-owl.git
cd finance-owl

# Install dependencies
bun install

# Start infrastructure (Postgres, Redis)
docker compose up -d postgres redis

# Set up environment variables
cp packages/backend/.env.example packages/backend/.env
cp packages/frontend/.env.example packages/frontend/.env
cp packages/mobile/.env.example packages/mobile/.env
# Edit .env with your secrets (JWT_SECRET, ENCRYPTION_KEY, etc.)

# Run database migrations and seed
bun run --filter @finance-owl/backend db:migrate
bun run --filter @finance-owl/backend db:seed

# Start all packages in dev mode
bun run dev
```

The frontend runs at `http://localhost:3000` and the backend API at `http://localhost:4000`.

### Production with Docker Compose

```bash
# Configure environment
cp .env.example .env
# Set JWT_SECRET, JWT_REFRESH_SECRET, ENCRYPTION_KEY, PLAID_CLIENT_ID, PLAID_SECRET

docker compose up -d
```

Caddy handles TLS automatically. Set the `DOMAIN` environment variable for your hostname.

## Project Structure

```
finance-owl/
  packages/
    backend/       # NestJS API server
    frontend/      # SvelteKit web application
    mobile/        # Expo / React Native mobile app
    shared/        # Formatting, plans, Sentry scrubbing, pagination envelope
    watch/         # Apple Watch package / experiments
  docker/          # Dockerfiles, Caddyfile, Redis config
  .github/         # CI/CD workflows (GitHub Actions)
  docker-compose.yml
  turbo.json
```

## Available Scripts

Run from the repository root:

| Command                    | Description                                                           |
| -------------------------- | --------------------------------------------------------------------- |
| `bun run dev`              | Start all packages in watch mode                                      |
| `bun run launch:check`     | Audit launch prerequisites, public assets, envs, and release blockers |
| `bun run launch:verify`    | Run the launch audit plus code-level verification commands            |
| `bun run build`            | Build all packages                                                    |
| `bun run lint`             | Lint all packages                                                     |
| `bun run typecheck`        | Type-check all packages                                               |
| `bun run test`             | Run unit tests                                                        |
| `bun run test:integration` | Run integration tests                                                 |
| `bun run test:e2e`         | Run end-to-end tests                                                  |
| `bun run format`           | Format code with Prettier                                             |
| `bun run format:check`     | Check formatting                                                      |

Backend-specific (run with `bun run --filter @finance-owl/backend`):

| Command       | Description                      |
| ------------- | -------------------------------- |
| `db:generate` | Generate Drizzle migration files |
| `db:migrate`  | Push schema to database          |
| `db:studio`   | Open Drizzle Studio GUI          |
| `db:seed`     | Seed the database                |
| `db:backup`   | Back up the database             |
| `db:restore`  | Restore a database backup        |
| `db:reset`    | Reset the database               |

## Documentation

- [Architecture Overview](ARCHITECTURE.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Security Policy](SECURITY.md)
- [Launch Readiness Guide](docs/launch-readiness.md)
- [App Store Metadata Template](docs/app-store-metadata.md)
- [Backend README](packages/backend/README.md)
- [Frontend README](packages/frontend/README.md)

## License

This project is licensed under the [GNU General Public License v3.0](LICENSE).
