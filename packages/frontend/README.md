# @finance-owl/frontend

SvelteKit 3 web application for Finance Owl.

## Running

```bash
# From repository root
bun run --filter @finance-owl/frontend dev      # Start dev server on port 3000
bun run --filter @finance-owl/frontend build    # Production build
bun run --filter @finance-owl/frontend preview  # Preview production build
```

## Tech Stack

- **SvelteKit 3** with Svelte 5
- **TailwindCSS 4** with forms and typography plugins
- **Chart.js** for financial data visualization
- **Sentry** for error monitoring (`@sentry/sveltekit`)
- **Playwright** for end-to-end tests
- **Vitest** for unit tests

Adapters: `@sveltejs/adapter-node` for self-hosted Docker deployments, `@sveltejs/adapter-vercel` for Vercel.

## Route Structure

All authenticated routes live under `src/routes/(app)/`:

| Route            | Description                                                        |
| ---------------- | ------------------------------------------------------------------ |
| `dashboard/`     | Overview with account balances, recent transactions, budget status |
| `accounts/`      | Financial accounts list and detail views                           |
| `transactions/`  | Transaction list, search, and categorization                       |
| `budgets/`       | Budget management and spending progress                            |
| `bills/`         | Upcoming due dates from subscriptions                              |
| `subscriptions/` | Recurring subscription management                                  |
| `savings/`       | Savings goals                                                      |
| `calculators/`   | Financial calculators                                              |
| `import/`        | Transaction import (CSV/OFX)                                       |
| `settings/`      | User preferences and security settings                             |
| `household/`     | Household member management                                        |
| `pricing/`       | Subscription plans                                                 |

Public routes:

| Route         | Description                          |
| ------------- | ------------------------------------ |
| `auth/`       | Login, registration, first-run setup |
| `onboarding/` | New user setup                       |
| `privacy/`    | Privacy policy                       |
| `terms/`      | Terms of service                     |
| `security/`   | Security information                 |

## Testing

```bash
bun run --filter @finance-owl/frontend test         # Unit tests (Vitest)
bun run --filter @finance-owl/frontend test:e2e     # E2E tests (Playwright)
bun run --filter @finance-owl/frontend test:e2e:ui  # E2E tests with Playwright UI
```

## Environment Variables

| Variable  | Description                                                |
| --------- | ---------------------------------------------------------- |
| `API_URL` | Backend API URL (default: `http://backend:4000` in Docker) |
| `PORT`    | Server port (default: 3000)                                |
