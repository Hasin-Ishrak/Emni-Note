# ADR 0001 — Runtime architecture

Status: accepted · Date: 2026-12-11

## Context

A notes app needs to publish up to ten queued notes at once, show live per-note progress,
survive restarts and multiple API instances, cache only daily-category notes, and keep an
admin audit trail that explains failures in plain language.

## Decisions

1. **BullMQ with one job per note, `jobId = noteId`.** The note is the natural idempotency key.
   A second live job for the same note is never created: if the job is waiting/active/delayed the
   producer reports `deduped`; if it is completed/failed it is removed and re-added.
2. **SSE over WebSocket.** Progress is one-way, `EventSource` reconnects for free, and cookie auth
   works without a handshake. Fan-out uses Redis pub/sub so any instance can serve any client.
   Snapshot on connect plus a capped replay list covers reconnects.
3. **Review ends the job.** `publish-note` moves the note to `PENDING_REVIEW`; admin approval is a
   separate transaction that sets `PUBLISHED`. `AUTO_APPROVE=true` exists only for demos.
4. **Cache only single DAILY notes.** Cursor pagination makes list cache keys unstable, and the
   brief only requires the note cache. TTL is computed to the next local midnight in the
   requester's IANA timezone.
5. **Cross-module ports instead of direct module imports.** `NoteCachePort` and `EventBusPort`
   let notes and reviews depend on capabilities, not on the queue implementation, avoiding a
   cycle between `NotesModule` and `PublishingModule`.
6. **Database is the source of truth for status.** BullMQ is a delivery mechanism; every status
   change is transactional and the scheduler reconciles drift. Redis lock prevents duplicate
   recovery across instances.
7. **Audit in the same transaction as admin mutations.** If the mutation rolls back, no audit row
   is left behind. System failures (jobs, Redis, auth) write after the fact with `actorId = NULL`.

## Consequences

- A note can be briefly `QUEUED` while its job is already waiting; `publish_jobs` carries that
  distinction, so no extra note status is needed.
- SSE clients must be authenticated with cookies; a bearer-token-only client would need a ticket.
- Keyset pagination means no `total` count; the UI shows prev/next and a page index instead.
- Redis is required for the queue, cache, SSE fan-out, and the lock. If Redis is down, the API
  degrades to database reads and returns `REDIS_UNAVAILABLE` for queue actions.
