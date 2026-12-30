# Finance Owl

A personal finance manager you run on your own server. It finds the charges that repeat, puts the next ones on a
calendar, and flags each bill three days before it is due.

[Landing page](https://finance-owl.lscaturchio.xyz) · [Architecture](ARCHITECTURE.md) · [Security](SECURITY.md)

> [!IMPORTANT]
> There is no hosted server yet. The landing page is live, but its sign-up buttons lead to an app with nothing behind
> it. To use Finance Owl today, run it yourself.

![The landing page: the headline "See every bill before it leaves your account" beside a widget of made-up bills, with the next 14 days drawn as a bar chart](docs/images/landing.webp)

It used to do more. Investments, credit scores, tax, an AI chat and thirty-odd other modules
[were removed](ARCHITECTURE.md#backend-architecture), along with every page that called them. A test now fails when the
web or mobile app calls a route the server does not have.

## What it does

- **Bills and subscriptions** found in your transaction history. Detection groups charges by merchant and amount, and
  notices price changes, trials, duplicates and subscriptions that have stopped.
- **Budgets** with rollover, alerts at 75, 90 and 100 percent, and suggestions from past spending.
- **Savings goals** with contributions.
- **Households** that share only the accounts each member chooses.
- **Your data in:** bank sync through Plaid, or CSV, OFX and QFX files, with rules that sort transactions into categories.
- **Calculators** for mortgages, refinancing, amortization, savings, net worth and debt-to-income.
- **Sign-in** with a password, plus passkeys or an authenticator app.

Bank tokens and authenticator secrets are encrypted in the database with AES-256-GCM. Transactions and balances are not:
they are as private as your server.

## Run it

You need [Bun](https://bun.sh/) 1.4 or later, [Node.js](https://nodejs.org/) 24 and [Docker](https://www.docker.com/).

```bash
git clone https://github.com/gr8monk3ys/finance-owl.git
cd finance-owl
bun install
bun run dev
```

`bun run dev` does the setup. It writes the `.env.local` files with fresh secrets, starts Postgres and Redis in Docker,
runs the migrations, and starts everything. The site is at `http://localhost:3000` and the API at
`http://localhost:4000`. If a port is taken it picks the next one and says so.

For six months of made-up transactions, run this in a second terminal and sign in as `demo@financeowl.com` with
`Demo123!`:

```bash
bun run --filter @finance-owl/backend db:seed
```

## Put it on a server

`docker-compose.yml` runs the site, the API, Postgres, Redis and Caddy, which gets the TLS certificate for `DOMAIN`.
Set these in `.env`:

| Variable                                                       | Value                                    |
| -------------------------------------------------------------- | ---------------------------------------- |
| `DOMAIN`                                                       | Your hostname                            |
| `POSTGRES_PASSWORD`                                            | A password you choose                    |
| `JWT_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_MASTER_SECRET` | `openssl rand -base64 48`, once for each |
| `ENCRYPTION_KEY`                                               | `openssl rand -hex 32`                   |
| `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV`                 | From Plaid, for bank sync                |

The compose file has at least two gaps today. It does not pass `ENCRYPTION_MASTER_SECRET` to the API, which refuses to start
without it, and it keeps the API on a network with no way out, so Plaid is unreachable. Save this as
`docker-compose.override.yml` to close them:

```yaml
services:
  backend:
    environment:
      - ENCRYPTION_MASTER_SECRET=${ENCRYPTION_MASTER_SECRET}
    networks: [public]
```

Then `docker compose up -d`. For Railway and Vercel instead, see [docs/deployment.md](docs/deployment.md).

## Limits

- The mobile app builds from source with Expo. It is not in the App Store or Google Play.
- The Apple Watch app is Swift source without an Xcode project. Treat it as an experiment.
- Bank sync needs your own Plaid account. Files work without one.
- Bill reminders and the weekly summary are not emailed until you set `SCHEDULED_EMAIL_JOBS_ENABLED=true` and an SMTP
  server on the API.

## Inside

| Package             | Stack                                                    |
| ------------------- | -------------------------------------------------------- |
| `packages/backend`  | NestJS 11, Drizzle, PostgreSQL 16, Redis 7, BullMQ       |
| `packages/frontend` | SvelteKit 3, Svelte 5, Tailwind CSS 4, Chart.js          |
| `packages/mobile`   | Expo 58, React Native 0.88, Zustand                      |
| `packages/shared`   | Formatting, plans, Sentry scrubbing, pagination envelope |
| `packages/watch`    | SwiftUI                                                  |

<details>
<summary>Every command</summary>

Run from the repository root:

| Command                    | Description                                                           |
| -------------------------- | --------------------------------------------------------------------- |
| `bun run dev`              | Set up and start all packages in watch mode                           |
| `bun run dev:setup`        | The setup alone                                                       |
| `bun run launch:check`     | Audit launch prerequisites, public assets, envs, and release blockers |
| `bun run launch:verify`    | Run the launch audit plus code-level verification commands            |
| `bun run build`            | Build all packages                                                    |
| `bun run check`            | Format, lint, types, unit tests, dependency boundaries                |
| `bun run lint`             | Lint all packages                                                     |
| `bun run typecheck`        | Type-check all packages                                               |
| `bun run test`             | Run unit tests                                                        |
| `bun run test:integration` | Run integration tests                                                 |
| `bun run test:e2e`         | Run end-to-end tests                                                  |
| `bun run format`           | Format code with Prettier                                             |
| `bun run format:check`     | Check formatting                                                      |

Backend-specific (run with `bun run --filter @finance-owl/backend`):

| Command       | Description                         |
| ------------- | ----------------------------------- |
| `db:generate` | Generate Drizzle migration files    |
| `db:migrate`  | Apply the migrations                |
| `db:push`     | Push the schema without a migration |
| `db:studio`   | Open Drizzle Studio GUI             |
| `db:seed`     | Seed the database                   |
| `db:backup`   | Back up the database                |
| `db:restore`  | Restore a database backup           |
| `db:reset`    | Reset the database                  |

</details>

[CONTRIBUTING.md](CONTRIBUTING.md) has the workflow. What still stands between this and a real launch is in
[docs/launch-readiness.md](docs/launch-readiness.md). The [backend](packages/backend/README.md) and
[frontend](packages/frontend/README.md) have their own READMEs.

## Licence

[GPL-3.0](LICENSE). Made by [Lorenzo Scaturchio](https://lscaturchio.xyz).
