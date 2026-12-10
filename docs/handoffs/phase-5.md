# Handoff — Phase 5 (integration, verification, docs)

## Final state

Working monorepo: NestJS API + Next.js web + shared contracts, Docker Postgres/Redis, seeded demo
data, unit tests, API smoke suite, and Playwright e2e.

## Verified

| Gate | Result |
| --- | --- |
| `pnpm typecheck` | 4/4 tasks clean |
| `pnpm lint` | api + web clean, 0 warnings |
| `pnpm test` | 14 tests passing (shared 7, api 7) |
| `pnpm test:smoke` | 33/33 checks against the live API |
| `pnpm test:e2e` | 2/2 Playwright tests (publish lifecycle, viewer RBAC) |
| `pnpm build` | 3/3 tasks (shared, api, web) |
| `docker compose ps` | emni-postgres healthy on 5433, emni-redis healthy on 6380 |
| Browser walkthrough | public feed, reading view, login, Tiptap editor, queue animation, admin review/approve, audit log, users, 403 |

## Behaviour to know

- `AUTO_APPROVE=false`: publishing ends at `PENDING_REVIEW`; the seeded admin approves.
- Queue slots retain their position through `PUBLISHING`, then release at `PENDING_REVIEW`/`FAILED`.
- Public note payloads contain no admin review messages; authors see them in the editor.
- The scheduler tick runs every 5 minutes and prunes audit rows older than 30 days (observed
  `audit.pruned` in the audit log).
- Login is throttled at 20 requests/minute per IP; global API limit is 240/minute.

## Demo accounts

`admin@gmail.com` / `moderator@gmail.com` (ADMIN), `user@gmail.com` (AUTHOR),
`viewer@emni.dev` (VIEWER) — all with password `1234`.
Queue starts with two drafts; several notes wait in review.

## Open items

See `docs/ATTENTION.md` for every deviation and judgement call, including cursor pagination,
Tiptap replacing markdown, port remapping, and the Neon configuration that is documented but not
active.

## Commit

Feature commit: `feat: complete notes desk with queue publishing, SSE progress, review, audit and
logging`. This handoff is committed immediately after it; `git log -1` is the exact final hash.
