# Emni Blog

A notes desk for authors: write notes, line up to ten in a queue, and publish the whole queue with a live, animated progress bar. RBAC, admin review, background publishing, cron recovery, and Redis caching are built in.

## Stack

| Layer | Choice |
| --- | --- |
| Monorepo | pnpm workspaces + Turborepo |
| Web | Next.js 15 App Router, TypeScript, Tailwind, shadcn-style primitives, TanStack Query, Framer Motion, Tiptap |
| API | NestJS 11, Drizzle ORM, PostgreSQL 16 |
| Queue | BullMQ via `@nestjs/bullmq` + Redis 7 |
| Scheduler | `@nestjs/schedule` cron, Redis lock |
| Realtime | SSE via `@Sse()` + Redis pub/sub |
| Validation | zod, shared package |
| Logging | pino + AsyncLocalStorage request context |
| Auth | JWT access + rotating refresh, httpOnly cookies, argon2id |

## Quick start

```bash
# 1. install
pnpm install

# 2. env (already created locally; copy for a fresh clone)
cp .env.example .env        # fill POSTGRES_PASSWORD, JWT secrets

# 3. postgres + redis
pnpm db:up                  # compose publishes 5433 (pg) and 6380 (redis)

# 4. schema + demo data
pnpm db:migrate
pnpm db:seed

# 5. run both apps
pnpm dev                    # web :3000, api :4000
```

Open http://localhost:3000. The API lives at http://localhost:4000/api/v1, readiness at `/api/v1/health/ready`.

### Demo accounts

All demo accounts use the password `1234` (the password minimum was lowered to 4 at the owner's
request; raise it before any real deployment).

| Role | Email | Password | Notes |
| --- | --- | --- | --- |
| ADMIN | `admin@gmail.com` | `1234` | renamed from `admin@emni.dev`, history kept |
| ADMIN | `moderator@gmail.com` | `1234` | moderator account; RBAC has three roles, so it carries ADMIN rights |
| AUTHOR | `user@gmail.com` | `1234` | renamed from `author@emni.dev`, owns the demo notes |
| VIEWER | `viewer@emni.dev` | `1234` | read, comment, like, share |

Re-running `pnpm db:seed` resets these four demo passwords back to `1234` and renames legacy
addresses if they still exist.

## Ports

| Service | Host port | Why |
| --- | --- | --- |
| Postgres | `5433` | a local PostgreSQL 19 already owns 5432 |
| Redis | `6380` | another project already owns 6379 |
| API | `4000` | |
| Web | `3000` | |

Change `DATABASE_URL` / `REDIS_URL` in `.env` if you free the default ports.

## Run it in VS Code

Prerequisites: **Node 22+**, **pnpm 10+**, **Docker Desktop** running, **VS Code**.

1. `File → Open Folder…` and open this folder (`D:\demo\Emni Blog`).
2. Open the integrated terminal with `` Ctrl+` `` (PowerShell is fine).
3. Run, once per checkout:

```powershell
pnpm install
Copy-Item .env.example .env   # skip if .env already exists
pnpm db:up                    # Postgres on 5433, Redis on 6380
pnpm db:migrate
pnpm db:seed
```

4. Start both apps:

```powershell
pnpm dev
```

5. Open **http://localhost:3000**. The API is on **http://localhost:4000/api/v1**, readiness on
   `/api/v1/health/ready`. `Ctrl+C` stops both watchers; `pnpm db:down` stops the containers.

Useful variations:

| Goal | Command |
| --- | --- |
| API only | `pnpm --filter @emni/api dev` |
| Web only | `pnpm --filter @emni/web dev` |
| Re-apply schema | `pnpm db:migrate` |
| Reset demo credentials (and re-seed notes if empty) | `pnpm db:seed` |
| Unit tests | `pnpm test` |
| API integration suite (API must be running) | `pnpm test:smoke` |
| Browser e2e (API + web must be running) | `pnpm test:e2e` |
| Fresh database (destroys data) | `docker compose down -v; pnpm db:up; pnpm db:migrate; pnpm db:seed` |

Recommended VS Code extensions: **ESLint**, **Prettier**, **Tailwind CSS IntelliSense**.

Notes:

- `.env` is gitignored and already contains the local database password and JWT secrets. Never commit it.
- Turbo builds `packages/shared` before the API and web start, so there is no separate build step.
- If `pnpm dev` reports `EADDRINUSE`, another dev server is already running on 3000 or 4000; stop it or
  use the single-app commands above.
- Compose deliberately publishes Postgres on **5433** and Redis on **6380** because 5432/6379 are used
  by other projects on this machine.

## Verification

| Check | Command | Current result |
| --- | --- | --- |
| Unit tests (shared catalog, cursor, sanitizer, cache TTL) | `pnpm test` | 14 passing |
| Typecheck (all workspaces) | `pnpm typecheck` | clean |
| Lint | `pnpm lint` | clean |
| Build | `pnpm build` | clean |
| API integration (auth, cap, worker, review, SSE, cache, audit) | `pnpm test:smoke` | 33/33 checks |
| Browser e2e | `pnpm test:e2e` | 2 passing (Playwright Chromium) |
| Queue timing (API must be running) | `pnpm test:queue` | ~2.0 s to `PENDING_REVIEW` |

`pnpm test:smoke` registers a throwaway author, runs the full lifecycle against the live API, and
deletes the author at the end, so the demo data is never touched. It expects `pnpm dev` (or a
production API) to be running.

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | build shared, then run web + api with watch |
| `pnpm build` | production build of every workspace |
| `pnpm lint` / `pnpm typecheck` | workspace-wide checks |
| `pnpm test` | unit + integration tests |
| `pnpm test:e2e` | Playwright suite |
| `pnpm db:generate` | generate a Drizzle migration from schema changes |
| `pnpm db:migrate` | apply migrations |
| `pnpm db:seed` | seed demo accounts and notes (idempotent) |
| `pnpm format` | Prettier write |

## Architecture

```mermaid
flowchart LR
  subgraph Web
    UI[Next.js App Router]
    Q[TanStack Query]
    SSE[EventSource]
  end
  subgraph API
    AUTH[Auth + RBAC]
    NOTES[Notes]
    QUEUE[Queue producer]
    WORKER[Publish worker]
    REVIEW[Admin review]
    AUDIT[Audit + pino]
    CACHE[Note cache]
    CRON[Recovery cron]
    EVENTS[SSE hub]
  end
  PG[(Postgres 16)]
  RD[(Redis 7)]
  BQ[(BullMQ notes-publish)]
  UI --> Q --> AUTH & NOTES & QUEUE & REVIEW & AUDIT
  SSE --> EVENTS
  QUEUE --> BQ --> WORKER
  WORKER --> PG
  WORKER --> CACHE
  WORKER --> EVENTS
  EVENTS --> RD
  CRON --> RD
  CRON --> BQ
  NOTES --> CACHE --> RD
  AUTH & NOTES & REVIEW & AUDIT --> PG
```

### Publish flow

```mermaid
sequenceDiagram
  participant A as Author
  participant API
  participant DB as Postgres
  participant Q as BullMQ
  participant W as Worker
  participant S as SSE
  A->>API: POST /queue/post-all
  API->>DB: publish_jobs PENDING (tx)
  API->>Q: add jobId=noteId x N
  API-->>A: 202 { enqueued }
  Q->>W: job
  W->>DB: note PUBLISHING, job ACTIVE
  W->>S: note.publishing (progress)
  W->>W: simulated publish
  W->>DB: PENDING_REVIEW (or PUBLISHED)
  W->>S: note.published
  S-->>A: segmented bar releases slot
  Note over A,S: admin approves PENDING_REVIEW → PUBLISHED
```

### Review flow

The publish job ends at `PENDING_REVIEW`. An administrator approves or declines with an **optional**
message; approving with an empty message is allowed and the author still sees the decision. Review
messages are private to the author and admins.

### Profile

Every signed-in role has a **Profile** page (`/profile`): display name, phone, address, profession,
bio, free-form details, timezone, and an optional new password. Email is read-only.

### Audit log

Admin-only, newest first, with plain-language actions ("Signed in", "Reviewed a note"). Severity,
entity ids, message codes, and raw JSON are intentionally hidden. Housekeeping (retention pruning)
runs on the server and is not written to the admin log.

### Notes cache policy

| Category | Behaviour |
| --- | --- |
| `DAILY` | cache-aside in Redis, TTL until end of day in the requester's timezone, invalidated on write |
| `LONG_TERM` | never cached, read from Postgres |

Keys: `emni:cache:note:{id}`, version `emni:cache:ver:notes:{authorId}`. List endpoints intentionally bypass the cache because cursor pagination makes list keys unstable.

### Recovery cron

Runs every five minutes behind `emni:lock:scheduler:recover` (SET NX PX + Lua release):

1. `QUEUED` notes never enqueued (older than 2 min).
2. `PUBLISHING` notes past `PUBLISH_TIMEOUT_MS` whose BullMQ job is not active.
3. `FAILED` notes with fewer than 3 attempts.
4. Prune `audit_logs` older than `AUDIT_RETENTION_DAYS` (default 30).

Safe across multiple API instances because every mutation re-checks current state and jobs are added with `jobId = noteId`.

## RBAC

| Capability | AUTHOR | VIEWER | ADMIN |
| --- | :---: | :---: | :---: |
| Read published notes | ✓ | ✓ | ✓ |
| Comment / like / share | ✓ | ✓ | ✓ |
| CRUD own notes | ✓ | | |
| Queue + post all (max 10) | ✓ | | |
| Read any note | | | ✓ |
| Approve / decline with message | | | ✓ |
| Manage users and roles | | | ✓ |
| Moderate comments | | | ✓ |
| Audit log | | | ✓ |

Anonymous visitors can read published notes and share them; commenting, liking, and dashboard access require a session.

## Error and notice messages

`packages/shared/src/messages.ts` is the single source of truth. Every API error returns:

```json
{ "error": { "code": "QUEUE_FULL", "userMessage": "Your queue is full (10 of 10)...", "hint": "...", "requestId": "..." } }
```

Every successful mutation can return `notice: { code, tone, text }`, which the web app shows as a toast. The admin audit log stores the operator-facing sentence and the same `requestId`, so a UI message can be traced to a server log line.

## Observability

- Structured pino logs in the API terminal: `http.request`, `db.connect`, `redis.connect`, `cache.hit`, `cache.miss`, `queue.job.*`, `scheduler.*`, `audit.recorded`.
- Redacted fields: cookies, authorization headers, passwords, tokens.
- `/api/v1/health` liveness, `/api/v1/health/ready` Postgres + Redis latency.
- Admin UI: **Audit log** page with filters and a system-health strip.

Set `LOG_PRETTY=false` for JSON logs in containers, `LOG_LEVEL=debug` for cache hit/miss detail.

## Neon (optional)

The app uses plain `pg`, so Neon works without code changes:

```dotenv
DATABASE_URL=postgres://user:pass@ep-xxx-pooler.region.aws.neon.tech/emni?sslmode=require
DIRECT_DATABASE_URL=postgres://user:pass@ep-xxx.region.aws.neon.tech/emni?sslmode=require
```

The app uses the **pooled** URL; `drizzle-kit` uses the **direct** URL because PgBouncer transaction pooling breaks migrations. Pool is capped at 8 connections with a 10s connect timeout; Neon cold starts are tolerated by the readiness probe.

## Environment

See `.env.example`. Notable flags:

| Variable | Default | Meaning |
| --- | --- | --- |
| `AUTO_APPROVE` | `false` | job ends at `PENDING_REVIEW`; `true` publishes immediately |
| `SCHEDULER_ENABLED` | `true` | recovery cron on/off |
| `PUBLISH_SIMULATED_MS` | `1200` | simulated publish duration |
| `PUBLISH_TIMEOUT_MS` | `600000` | stuck `PUBLISHING` threshold |
| `QUEUE_CAPACITY` | `10` | hard queue cap |
| `AUDIT_RETENTION_DAYS` | `30` | audit prune window |
| `CACHE_ENABLED` | `true` | DAILY cache toggle |

## Project layout

```
apps/api     NestJS API, Drizzle schema/migrations, BullMQ worker, cron, SSE
apps/web     Next.js app (public feed, dashboard, queue, admin)
packages/shared  zod schemas, enums, messages, cursor pagination, SSE types
docs         naming decisions, attention log, ADRs, phase handoffs
```

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `password authentication failed` | `.env` `DATABASE_URL` must match `POSTGRES_PASSWORD`; recreate the volume if the password changed after first boot: `docker compose down -v && pnpm db:up` |
| Port already in use | Compose already avoids 5432/6379; change `5433`/`6380` if needed |
| Queue stuck after restart | The cron recovers within 5 minutes, or re-run `POST /queue/post-all` |
| SSE not updating | Check the network tab for `/events/stream`; cookies must be sent (`withCredentials`) and CORS origin must match `WEB_ORIGIN` |
| Cache never hits | DAILY notes only, and only the single-note endpoint is cached |
