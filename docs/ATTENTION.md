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
