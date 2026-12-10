# Handoff — Phase 1 (plan) → Phase 3 (scaffold)

## State

Greenfield repo, only `skills-lock.json` and `.agents/` existed. No git history before this phase.
`git init` done. No application code yet.

## Agreed decisions

| Gate | Decision |
| --- | --- |
| D1 | JWT access (15m) + rotating refresh (7d), both httpOnly cookies, argon2id (`@node-rs/argon2`), hashed refresh tokens, CSRF double-submit |
| D2 | SSE via `@Sse()`, Redis pub/sub fanout, snapshot + `Last-Event-ID` replay |
| D3 | Admin review before publishing; job ends at `PENDING_REVIEW`; approve → `PUBLISHED`, decline → `REJECTED` |
| D4 | Scheduler is recovery-only (no future scheduled publishing) |
| D5 | Cursor/keyset pagination everywhere |
| D6 | Anonymous reads of published notes; login for interactions |
| D7 | Tracked shares with channel rows and counts |
| D8 | Tiptap rich text, sanitized HTML, reading-view preview |
| D9 | Cap 10 per author counting `QUEUED + PUBLISHING`, hard 409 |
| D10 | Seed 3 accounts + sample notes |
| D11 | Full dependency list approved |
| D12 | Admin: review + users + read all notes + moderate comments |
| D13 | Redis pub/sub fanout for SSE |
| D14 | Docker Postgres locally (published on 5433), Neon documented but inactive |
| D15 | pino + custom AsyncLocalStorage request context |
| D16 | Audit: admin mutations + all failures, `actorId NULL` for system |
| D17 | 30-day audit retention, pruned by the scheduler under the same lock |

## Scope

Monorepo (`@emni/shared`, `@emni/api`, `@emni/web`), Docker PG16 + Redis 7, RBAC, notes CRUD,
10-slot queue, BullMQ publishing, cron recovery, SSE progress, DAILY cache-aside, admin audit log,
friendly message catalog, structured pino logs, tests, docs.

## Next phase

Phase 3 — scaffold workspace, compose, env, shared package, Drizzle schema, API/web skeletons,
then Phase 4 parallel build.
