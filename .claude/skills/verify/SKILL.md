---
name: verify
description: Boots finance-owl (SvelteKit frontend alone, or the full stack with the NestJS API on Postgres and Redis) and checks the sign-in page and /api/health respond.
---

## Install

```sh
bun install --frozen-lockfile
bun run build --filter @finance-owl/shared   # frontend and backend import its dist/
```

Skip the shared build and every frontend route answers 500 with
`ERR_RESOLVE_PACKAGE_ENTRY_FAIL`.

## Frontend only (no Docker)

```sh
FRONTEND_PORT=3000 bun run --filter @finance-owl/frontend dev
curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/auth/login   # 200
curl -s localhost:3000/auth/login | grep -o '<title>[^<]*</title>'   # <title>Sign In - Finance Owl</title>
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' localhost:3000/dashboard   # 303 .../auth/login
```

Stop it with Ctrl-C, or `pkill -f 'vite dev --port 3000'`.

## Full stack (needs Docker)

`bun run dev` writes `.env.local` files with generated secrets, starts Postgres
and Redis from `docker-compose.dev.yml`, runs the Drizzle migrations, then
starts the API on 4000 and the frontend on 3000 (it picks the next free port
and prints it when one is taken).

```sh
bun run dev
curl -s localhost:4000/api/health   # 200, JSON with "status":"ok"
```

Stop it with Ctrl-C, then `docker compose -f docker-compose.dev.yml down`.
