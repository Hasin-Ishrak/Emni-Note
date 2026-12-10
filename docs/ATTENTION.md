# Attention log

Append-only. Short bullets for decisions, deviations, and anything the owner may want to revert.

- **Ports moved.** Local PG 19 owns `5432` and another project's Redis owns `6379`, so Compose publishes `5433:5432` and `6380:6379`. `DATABASE_URL`/`REDIS_URL` already point there.
- **Local Postgres password is in `.env` only** (gitignored). It was also pasted into chat, so rotate it after the demo. `.env.example` carries `<password>`.
- **Neon was requested then replaced by local Postgres** (owner's answer). Pooled/direct URL split is documented in `.env.example` and README, but Neon is not exercised.
- **D5 = cursor/keyset**, chosen over offset. shadcn `Pagination` therefore runs in prev/next + page-indicator mode; no numbered jumps and no `total`, because keyset cannot produce a cheap count.
- **D8 = Tiptap rich text**, chosen over markdown. The "markdown preview" requirement becomes a sanitized rich-text reading view. `notes.content` stores sanitized HTML; `sanitize-html` runs on write and again on read. Markdown renderer deps were dropped.
- **Publish is simulated** (`PUBLISH_SIMULATED_MS`, default 1200ms) so the 10-slot progress animation is visible. Swap `PublishService.publish()` for a real adapter later.
- **`AUTO_APPROVE=false`** by default: the job ends at `PENDING_REVIEW` and the seeded admin must approve. Set `AUTO_APPROVE=true` for an unattended demo.
- **`ui-ux-pro-max` was missing at kickoff**, then installed. Frontend agent uses `ui-ux-pro-max`, `frontend-design`, and `web-design-guidelines`.
- **Architecture note.** Audit rows for admin mutations are written inside the same transaction as the mutation; system failures (jobs, Redis, auth) are written after the fact with `actorId = NULL`.
- **Cache scope.** Only single DAILY note reads are cached. List endpoints always read Postgres, because keyset cursors make list cache keys unstable.
- **Queue slots stay occupied while publishing.** The worker keeps `queuePosition` through `PUBLISHING` and clears it on completion, so the UI can keep the note in its slot until the job ends. The snapshot endpoint includes both `QUEUED` and `PUBLISHING` rows.
- **Public review messages are not public.** `GET /notes/public/:id` returns `reviews: []`, and `GET /notes/:id/reviews` is author/admin only. A previous build leaked admin decline messages to anonymous readers; cached public notes were flushed.
- **SSE snapshot can arrive in two frames.** Nest flushes a leading newline, so tests read until `event: snapshot` rather than assuming the first chunk contains it.
- **Playwright Chromium is installed** (`pnpm exec playwright install chromium`) and `e2e/flow.spec.ts` passes 2/2: the full publish lifecycle plus the viewer RBAC redirect. The suite needs the API and web running; the config reuses existing servers on 3000/4000.
- **Login throttling is 20 requests/minute per IP** (raised from 10 after repeated test runs exhausted the window). Account-level lockout is not implemented.
- **Password minimum lowered to 4** at the owner's request so the demo password `1234` works for registration and profile changes. This is a deliberate deviation from the production standard; restore `min(8)` in `packages/shared/src/schemas.ts` before any real deployment.
- **Demo credentials changed.** `admin@gmail.com` (renamed from `admin@emni.dev`, id preserved), `moderator@gmail.com` (extra ADMIN, since RBAC has no separate moderator role), `user@gmail.com` (renamed from `author@emni.dev`, id preserved), `viewer@emni.dev`. All use password `1234`. `pnpm db:seed` re-applies these values idempotently.
- **Review messages are optional.** `reviews.message` defaults to `''`, the 5-character CHECK constraint was dropped, and both approve and decline accept an empty message. Authors still see the decision in the editor.
- **Audit housekeeping is no longer an audit event.** The 30-day prune still runs, but `audit.pruned` rows are no longer written; the event goes to the server log instead. Existing rows are hidden by the UI.
- **Profile fields added** to `users`: `phone`, `address`, `bio`, `profession`, `details` (all nullable), exposed through `GET/PATCH /auth/me`.
- **`baseUrl` removed from `apps/api/tsconfig.json`.** It was unused and triggers the TypeScript 5.9 deprecation squiggle in VS Code.
- **Dev server uses Turbopack** (`next dev --turbopack`) to cut the click-to-render delay. AbortErrors from cancelled queries are now swallowed instead of surfacing as "signal is aborted without reason".
- **Visual refresh**: violet accent, rounded corners, hover lift and shadows; the auth page no longer carries an app-explainer panel.


- **Theme toggle is a dropdown** (Light / Dark / System). Screenshots were taken in the default dark appearance.

