# Handoff — Phase 3 (scaffold) → Phase 4 (parallel build)

## Done

- Git repo initialised.
- Workspace: `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, flat ESLint, Prettier,
  `.gitignore`, `.env.example`, `.env` (gitignored, real local password inside).
- `packages/shared`: enums, constants, zod schemas, message catalog (errors + notices),
  cursor pagination helpers, SSE/DTO types. Builds to `dist`.
- `apps/api` foundation: ConfigModule, Throttler, Schedule, Bull root, DatabaseService (pg pool,
  pool max 8, statement timeout 15s, SSL detection), RedisService (client + subscriber), TokenService
  (HS256, argon2-compatible claims), global AuthGuard/RolesGuard/CsrfGuard, Zod pipe, response
  interceptor (`{data, notice, pageInfo}`), exception filter with friendly bodies, pino logger +
  AsyncLocalStorage request context, HTML sanitizer, cross-module ports.
- Schema: 9 tables (`users`, `refresh_tokens`, `notes`, `reviews`, `comments`, `likes`, `shares`,
  `publish_jobs`, `audit_logs`) with all required indexes, partial unique queue-position index,
  range checks, message-length checks. Migration `drizzle/0000_living_sentinels.sql` generated and
  applied to the local compose Postgres.
- Seed: 3 demo accounts, 11 notes across every status, a review, comments, likes, shares.
- Docker Compose: Postgres 16 on host 5433, Redis 7 on host 6380 (5432/6379 are owned by another
  project). Both healthy.
- README written with setup, scripts, diagrams, RBAC matrix, cache policy, Neon notes, troubleshooting.

## In flight (Phase 4 agents, disjoint ownership)

| Agent | Scope |
| --- | --- |
| backend-agent | auth, users, notes, reviews, comments, likes, shares |
| queue-agent | queue, publishing, events/SSE, scheduler, cache |
| frontend-agent | all of `apps/web` |

## Notes for the next phase

- `app.module.ts` intentionally imports only foundation modules. Wire the agent modules after they
  report, then typecheck.
- Local ports differ from defaults; see `docs/ATTENTION.md`.
- Seed password `Password123!` for all three demo accounts.

## Next phase

Phase 4 — merge agent output, wire modules, typecheck, then QA and security review.
