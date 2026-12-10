# Handoff — Phase 6 (UX, profile, optional review, audit cleanup)

## What changed

- **Optional review message.** `reviews.message` defaults to `''`; the 5-character CHECK is gone.
  Approve and decline work with an empty message; the author's editor shows "No message was left."
- **Profile.** New `/profile` for every signed-in role: name, phone, address, profession, bio,
  details, timezone, optional password. Backend columns added (`users.phone/address/bio/profession/details`).
- **Audit log.** Severity, entity type, message code, request ids, and raw JSON removed; actions are
  plain language; `audit.pruned` is hidden and no longer written.
- **Copy and design.** No em dashes in UI copy, no app-explainer panel on auth, violet accent,
  rounded corners, hover lift/shadows on buttons/cards including the "Two kinds of work" card.
- **Responsiveness.** Dev uses Turbopack, query client has a 30s stale time, app-group loading
  skeleton, optimistic review/dequeue/reorder/post-all, and aborts are swallowed.
- **Enter to submit.** Login, register, profile, comments (Shift+Enter for newline), and the review
  dialog all submit from the keyboard.
- **tsconfig.** `baseUrl` removed from `apps/api/tsconfig.json` (unused, TS 5.9 deprecation).
- **Queue timing test.** `pnpm test:queue` measures queue → terminal and cleans up after itself.

## Verification

| Check | Result |
| --- | --- |
| `pnpm typecheck` | clean |
| `pnpm lint` | clean |
| `pnpm test` | 14 unit tests pass |
| `pnpm test:smoke` | 36/36 (includes empty-message approve and decline) |
| `pnpm test:e2e` | 2/2 |
| `pnpm test:queue` | ~1.94 s to `PENDING_REVIEW`, queue released |
| Browser | home (light + dark), login Enter, profile save Enter, review dialog Enter with no message, audit table, queue page |

## Migration

`apps/api/drizzle/0001_rare_lilith.sql` adds the profile columns and relaxes the review message.

## Demo queue

The verification runs consumed the queued demo notes, so the queue may start empty. Creating and
queueing a note restores it; `pnpm db:seed` reseeds notes only when the demo author has none.

## Commit

Feature commit recorded after this handoff; `git log -1` shows the exact hash.
