<div align="center">

# ✒️ Emni Note

**A quiet desk for daily notes and long reads.**
Write slowly, line your notes up in a waiting room, and let them go out one by one, with care.

Built by **Hasin Ishrak**

![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=000)
![NestJS](https://img.shields.io/badge/NestJS-11-e0234e?logo=nestjs)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=fff)
![Redis](https://img.shields.io/badge/Redis-7-dc382d?logo=redis&logoColor=fff)
![BullMQ](https://img.shields.io/badge/BullMQ-5-ea4c89)
![Drizzle](https://img.shields.io/badge/Drizzle-ORM-c5f74f?logo=drizzle&logoColor=000)
![pnpm](https://img.shields.io/badge/pnpm-12.28-f69220?logo=pnpm&logoColor=fff)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=fff)

[Features](#-features) · [Quick start](#-quick-start) · [Note lifecycle](#note-lifecycle-and-edit-locks) · [System design](#-system-design) · [Logs](#-terminal-logs) · [API](#-api-at-a-glance) · [Troubleshooting](#-troubleshooting) · [Author](#-author)

</div>

---

## 📖 Contents

- [Features](#-features)
- [Tech stack](#-tech-stack)
- [Quick start](#-quick-start)
- [Demo accounts](#-demo-accounts)
- [Roles and permissions](#-roles-and-permissions)
- [System design](#-system-design)
  - [Architecture](#architecture)
  - [Publishing pipeline (queue + worker)](#publishing-pipeline-queue--worker)
  - [Image uploads (Cloudinary)](#image-uploads-cloudinary)
  - [Scheduled jobs (cron)](#scheduled-jobs-cron)
  - [Live updates (SSE)](#live-updates-sse)
  - [Caching](#caching)
  - [Authentication and sessions](#authentication-and-sessions)
  - [Note lifecycle and edit locks](#note-lifecycle-and-edit-locks)
  - [Bans](#bans)
  - [Dashboard overview](#dashboard-overview)
- [Terminal logs](#-terminal-logs)
- [Edge cases we handle](#-edge-cases-we-handle)
- [Error messages](#-error-messages)
- [API at a glance](#-api-at-a-glance)
- [Web pages](#-web-pages)
- [Environment variables](#-environment-variables)
- [Scripts](#-scripts)
- [Testing](#-testing)
- [Project layout](#-project-layout)
- [Database and migrations](#-database-and-migrations)
- [Troubleshooting](#-troubleshooting)
- [Before going to production](#-before-going-to-production)
- [Author](#-author)

---

## ✨ Features

|     | Feature               | What it means                                                                                                                                |
| :-: | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 📝  | **One step composer** | Write, add images if you like, press **Post** to add the note to the waiting room. **Send all** starts sending. Only complete drafts save themselves. |
| 👁️  | **True preview**      | The preview uses the same component as the published page: title, meta, text and gallery, plus the feed card.                                |
| 🖼️  | **Images**            | Up to 3 per note. Pick more and a picker asks which 3 to keep; the rest are let go. They show in the preview at once and upload on **Post**. Moderators see them in the review sheet. |
| 🔒  | **Edit locks**        | Drafts and unsent notes are editable. Waiting for review: editable until a moderator opens it. After that: read or delete only.              |
| 🚫  | **Bans**              | Moderators ban a writer or reader, with or without a message. A banned account can read, but not write, comment, like or share.              |
| 📊  | **Dashboard**         | Calm and short: 4 stat cards, a 14 day activity chart, trust and recent notes, plus a Moderation and a System card by role.                  |
| ⏳  | **Waiting room**      | Notes added with **Post** wait here. Unfinished drafts stay on the dashboard under **Unfinished notes**. Lined up notes can be reordered and sent one by one with **Send all**. |
| 🛰️  | **Send desk**         | A small floating panel animates the note being sent instead of a plain progress bar.                                                         |
| 🔁  | **Clear failures**    | Every failed send shows a plain reason (for example "This image is larger than 5 MB") and can be retried.                                    |
| 🛡️  | **Moderation desk**   | Moderators and admins read the full note and its images, approve or decline with an optional message, and hide or unhide live notes.          |
| 🌟  | **Trusted writers**   | After 3 approved notes a writer publishes without review. A decline or hide resets that.                                                     |
| 🔔  | **Announcements**     | Every 10 minutes new posts are announced to everyone through a live bell.                                                                    |
| 🕰️  | **Derived timezone**  | Worked out from city and country. No address means Asia/Dhaka.                                                                               |
| 🔐  | **Password change**   | Needs the current password. Ends every other session at once, including open live connections.                                               |
| 👥  | **Admin tools**       | Users table (role, trust, delete), plain language audit log, page based tables with search and sort.                                         |
| 📚  | **My posts**          | A paged log of every note you wrote, with its status and history.                                                                            |
| 💬  | **Reader actions**    | Comment, like and share published notes. Anonymous visitors can read and share.                                                              |
| 🎞️  | **Motion**            | Micro animations everywhere, numbers count up from 1, GSAP for the send desk. Respects reduced motion.                                       |
| 🌗  | **Themes**            | Light, dark or system. Bell and theme switch live in the top bar.                                                                            |
| 🧾  | **Terminal logs**     | Redis, BullMQ and every cron job log a clear line when they start, succeed, skip or fail.                                                    |
| ⚡  | **One command**       | `pnpm dev` prepares `.env`, Docker, migrations and demo data, starts API and web, then opens the browser.                                    |

---

## 🧰 Tech stack

### Monorepo

| Tool                      | Why                                                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **pnpm 12.28 workspaces** | Fast, strict installs. One lockfile for every package.                                                          |
| **Turborepo**             | Runs `dev`, `build`, `lint`, `test` across packages in the right order and caches results.                      |
| **`@emni/shared`**        | zod schemas, DTO types, error messages, labels and constants shared by API and web, so both sides always agree. |

### Backend (`apps/api`)

| Library                       | Used for                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| **NestJS 11**                 | Modules, controllers, guards, dependency injection.                                   |
| **Drizzle ORM** + `pg`        | Type safe SQL close to plain Postgres, migrations from `drizzle-kit`.                 |
| **PostgreSQL 16**             | Source of truth: users, notes, reviews, jobs, audit. Transactions and advisory locks. |
| **Redis 7** (`ioredis`)       | BullMQ storage, pub/sub for live events, cron locks, the Daily note cache.            |
| **BullMQ** (`@nestjs/bullmq`) | Background publish worker with retries, backoff and rate limiting.                    |
| **`@nestjs/schedule`**        | Cron jobs: announce, recovery, image cleanup.                                         |
| **SSE** (`@Sse()`)            | Live queue progress, moderation updates and the public bell.                          |
| **`@node-rs/argon2`**         | Password hashing (argon2id).                                                          |
| **JWT** + httpOnly cookies    | Access token plus rotating refresh token.                                             |
| **`@nestjs/throttler`**       | Rate limiting: 240 requests per minute, 20 per minute on sign in and register.        |
| **helmet**, CSRF guard        | Security headers and double submit CSRF protection.                                   |
| **`sanitize-html`**           | Cleans note HTML on write and again on read.                                          |
| **`city-timezones`**          | Offline city and country to timezone lookup.                                          |
| **pino**                      | Structured logs with request ids, secrets redacted.                                   |
| **zod**                       | Request validation and environment validation at boot.                                |
| **Cloudinary REST**           | Image storage through a small adapter, no SDK.                                        |

### Frontend (`apps/web`)

| Library                                    | Used for                                                                        |
| ------------------------------------------ | ------------------------------------------------------------------------------- |
| **Next.js 16** (App Router, Turbopack)     | Pages, layouts, server and client components.                                   |
| **React 19**                               | UI.                                                                             |
| **TanStack Query**                         | Fetching, caching and refreshing server data.                                   |
| **TanStack Table v8**                      | The data table kit for users, audit log, waiting room, moderation and My posts. |
| **nuqs**                                   | Keeps table page, sort and search in the URL so links and the back button work. |
| **Tiptap**                                 | Rich text editor.                                                               |
| **Tailwind CSS 3** + **shadcn/ui** (Radix) | Design system and accessible primitives.                                        |
| **Framer Motion**                          | Component enter, exit and layout animation.                                     |
| **GSAP** + `@gsap/react`                   | The send desk timeline animation.                                               |
| **sonner**                                 | Toasts.                                                                         |

### Tooling

| Tool                                     | Used for                                                 |
| ---------------------------------------- | -------------------------------------------------------- |
| **Docker Compose**                       | Postgres and Redis with health checks and named volumes. |
| **Vitest**                               | Unit tests in every package.                             |
| **Smoke script** (`scripts/smoke.mjs`)   | 191 checks against a live API.                           |
| **Playwright**                           | Browser end to end tests.                                |
| **ESLint**, **Prettier**, **TypeScript** | Lint, format, strict types.                              |

---

## 🚀 Quick start

**You need:** Node 22 or newer, pnpm 12, Docker Desktop (running).

Open the folder in VS Code, open a terminal and run:

```bash
pnpm install   # first time only
pnpm dev
```

That is all. `pnpm dev` runs `scripts/dev.mjs`, which prints one ✔ or ✖ line per step:

| Step         | What happens                                                                                                    |
| ------------ | --------------------------------------------------------------------------------------------------------------- |
| `.env`       | Created from `.env.example` if missing, with fresh JWT secrets and a Postgres password that matches Docker.     |
| Dependencies | `pnpm install` if `node_modules` is missing.                                                                    |
| Ports        | Checks 3100 and 4000 are free. If not, names the process and its PID and stops.                                 |
| Docker       | Checks Docker is running (on Windows it tells you to start Docker Desktop), then `docker compose up -d --wait`. |
| Database     | Creates the database named in `DATABASE_URL` if missing, runs migrations, seeds demo data on an empty database. |
| Start        | Runs API and web together, waits until both answer, prints the URLs and demo accounts.                          |
| Browser      | Opens http://localhost:3100. Skip with `pnpm dev --no-open` or `EMNI_NO_OPEN=1`.                                |

Stop with `Ctrl+C`: both apps are stopped and ports 3100 and 4000 are freed. In VS Code you can also run the **dev** task (`Ctrl+Shift+B`).

<details>
<summary>Manual steps (what <code>pnpm dev</code> does for you)</summary>

```bash
pnpm install
cp .env.example .env            # PowerShell: Copy-Item .env.example .env, then fill the secrets
pnpm db:up                      # Postgres on 5433, Redis on 6380
pnpm db:migrate
pnpm db:seed
pnpm dev:apps                   # API and web only, no checks
```

</details>

| Service                      | URL                                       |
| ---------------------------- | ----------------------------------------- |
| Web                          | http://localhost:3100                     |
| API                          | http://localhost:4000/api/v1              |
| Liveness                     | http://localhost:4000/api/v1/health       |
| Readiness (Postgres + Redis) | http://localhost:4000/api/v1/health/ready |

> **Why 3100?** The web app deliberately stays off port `3000`, which is often held by another app.
> Postgres and Redis use `5433` and `6380` for the same reason.

> **One API per Redis.** Only one API may consume the publishing queue (`emni:notes-publish`).
> Two APIs on the same Redis would split the queue and race the same jobs.
> The API also refuses to start if the database migrations do not match the bundled migration journal.

Stop everything with `Ctrl+C`, then `pnpm db:down` for the containers.

---

## 🔑 Demo accounts

Every demo account uses the password **`1234`**.

| Role         | Email                 | What to try                                                                          |
| ------------ | --------------------- | ------------------------------------------------------------------------------------ |
| ✍️ Author    | `user@gmail.com`      | Write a note, add images, press **Post** to add it to the waiting room, then **Send all**. Unfinished drafts stay on the dashboard. |
| 🛡️ Moderator | `moderator@gmail.com` | Approve, decline, hide and unhide in the moderation desk.                            |
| 👑 Admin     | `admin@gmail.com`     | Users table, trust toggle, audit log, plus everything a moderator can do.            |
| 👀 Viewer    | `viewer@emni.dev`     | Read, comment, like and share.                                                       |

Running `pnpm db:seed` again resets these passwords to `1234`. It is idempotent.

---

## 🧭 Roles and permissions

Access control is **role based** (guards check the role) with **attribute checks** on top (rules check ownership, note status, trust and hidden state).

| Capability                        | Viewer |   Author   | Moderator | Admin |
| --------------------------------- | :----: | :--------: | :-------: | :---: |
| Read published notes              |   ✓    |     ✓      |     ✓     |   ✓   |
| Comment, like, share              |   ✓    |     ✓      |     ✓     |   ✓   |
| Write own notes, add images       |        |     ✓      |     ✓     |   ✓   |
| Edit own notes while unlocked ¹   |        |     ✓      |     ✓     |   ✓   |
| Waiting room and Send all         |        |     ✓      |     ✓     |   ✓   |
| Own notes skip review             |        | if trusted |     ✓     |   ✓   |
| Read any note                     |        |            |     ✓     |   ✓   |
| Approve, decline, hide, unhide    |        |            |     ✓     |   ✓   |
| Ban and unban writers and readers |        |            |     ✓     |   ✓   |
| Ban and unban moderators          |        |            |           |   ✓   |
| Announce now                      |        |            |           |   ✓   |
| Users, roles, trust, delete       |        |            |           |   ✓   |
| Audit log, moderate comments      |        |            |           |   ✓   |

¹ See [Note lifecycle and edit locks](#note-lifecycle-and-edit-locks). Nobody can ban an admin or themselves. A **banned** account of any role keeps only the read column.

**Trusted writers.** Each approval adds 1 to `users.approved_count`. At `TRUST_THRESHOLD` (default 3) the writer becomes trusted. A decline or a hide sets `trusted=false` and `approved_count=0`. Admins can switch trust by hand. Every change is written to the audit log.

---

## 🏗️ System design

### Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js app]
    TQ[TanStack Query]
    ES[EventSource]
  end
  subgraph API[NestJS API]
    AUTH[Auth + guards]
    NOTES[Notes]
    ATT[Attachments]
    QUEUE[Queue producer]
    WORKER[Publish worker]
    MOD[Moderation + trust]
    CRON[Schedulers]
    EVENTS[SSE hub]
    CACHE[Note cache]
  end
  PG[(PostgreSQL)]
  RD[(Redis)]
  BQ[(BullMQ)]
  CL[(Cloudinary)]

  UI --> TQ --> AUTH & NOTES & ATT & QUEUE & MOD
  ES --> EVENTS
  UI -- signed upload --> CL
  ATT --> CL
  QUEUE --> BQ --> WORKER
  WORKER --> PG & CL & EVENTS
  CRON --> BQ & RD & PG & CL
  EVENTS <--> RD
  NOTES --> CACHE --> RD
  AUTH & NOTES & MOD --> PG
```

### Publishing pipeline (queue + worker)

```mermaid
sequenceDiagram
  participant A as Author
  participant API
  participant DB as Postgres
  participant Q as BullMQ
  participant W as Worker
  participant S as SSE

  A->>API: POST /queue/post-all
  API->>DB: one publish_jobs row per note (same batch_id)
  API->>Q: add only the FIRST note (drip feed)
  API-->>A: 202 accepted
  Q->>W: job
  W->>DB: note PUBLISHING
  W->>S: progress event → send desk animates
  W->>W: verify and move images, publish
  W->>DB: PUBLISHED (trusted) or PENDING_REVIEW
  W->>S: done event
  W->>Q: add the NEXT note
```

| Setting          | Value                                    | Why                                                                                                 |
| ---------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Queue size       | unlimited                                | Writers can line up as many notes as they like.                                                     |
| Drip feed        | one live job per author                  | One writer cannot flood the worker; others still get turns. Serialised by a Postgres advisory lock. |
| Concurrency      | 3 jobs at once                           | Spreads load across writers.                                                                        |
| Rate limit       | 5 jobs per second                        | Protects Cloudinary and the database.                                                               |
| Retries          | 3 attempts, exponential backoff from 5 s | Rides out short outages.                                                                            |
| Permanent errors | `UnrecoverableError`, no retry           | Bad content or a missing image will never succeed, so we stop at once.                              |
| Job timeout      | `PUBLISH_JOB_TIMEOUT_MS` (2 min)         | A hung attempt fails with `PUBLISH_TIMEOUT` and retries.                                            |

Every attempt is stored on its `publish_jobs` row (`attempt_log`, `error_code`, `attachment_name`, `dispatched_at`), so the waiting room can say exactly which image failed and why.

### Image uploads (Cloudinary)

```mermaid
sequenceDiagram
  participant B as Browser
  participant API
  participant C as Cloudinary
  participant W as Worker

  B->>API: POST /media/sign (note id)
  API-->>B: signature (checks owner, count, config)
  B->>C: upload file to emni/tmp (direct, signed)
  C-->>B: public_id
  B->>API: POST /notes/:id/attachments { publicId }
  API->>C: fetch asset, check format and size
  API-->>B: attachment saved
  Note over W,C: at publish time
  W->>C: verify, move to emni/notes/{noteId}, update asset_folder
```

- Files never pass through our server, so it stays light.
- Allowed: **jpg, jpeg, png, webp, gif**, up to **5 MB** each, **3** per note.
- Only ids inside `emni/tmp/` are accepted, and any `..` is rejected.
- Leave the `CLOUDINARY_*` variables empty to turn images off. Notes without images still work.

### Scheduled jobs (cron)

Every cron takes a Redis lock first (`SET NX PX` + Lua release), so it runs once even with several API instances.

| Schedule     | Lock                           | What it does                                                                                                                                                                                            |
| ------------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every 10 min | `emni:lock:scheduler:announce` | Finds live, not hidden notes with `announced_at` empty, marks them and publishes them on `emni:events:public`. Admins can also trigger it with `POST /moderation/announce-now`.                         |
| Every 5 min  | `emni:lock:scheduler:recover`  | Puts truly stuck `PUBLISHING` notes back in line, restarts chains with nothing live in BullMQ, prunes audit rows older than `AUDIT_RETENTION_DAYS`. Leaves jobs that are just waiting or delayed alone. |
| Every hour   | `emni:lock:scheduler:media`    | Deletes images in `emni/tmp` older than 24 hours that belong to no note.                                                                                                                                |

### Live updates (SSE)

| Stream                      | Who             | Carries                                                    |
| --------------------------- | --------------- | ---------------------------------------------------------- |
| `GET /events/stream`        | signed in users | queue progress, review results, moderation updates         |
| `GET /events/public`        | everyone        | new post announcements for the bell                        |
| `GET /events/public/recent` | everyone        | the last announcements, so the bell is filled on page load |

Events go through Redis pub/sub, so every API instance can deliver them. Streams send a heartbeat and are closed if the user's password changes.

### Caching

| Note type      | Behaviour                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Daily note** | Cache aside in Redis. Lives until the end of the day in the reader's timezone (1 minute to 1 day). Cleared whenever the note changes. |
| **Long read**  | Never cached. Always read from Postgres.                                                                                              |

Only the single note endpoint is cached. Lists skip the cache because cursor pagination makes list keys unstable. If Redis fails, reads fall back to Postgres quietly. Turn caching off with `CACHE_ENABLED=false`.

### Authentication and sessions

- **Access token** (15 min) and **refresh token** (7 days) in httpOnly cookies. Refresh tokens rotate on every use.
- **CSRF:** double submit cookie, checked by a global guard.
- **Password change** (`PATCH /auth/password`) needs the current password and:
  - sets `password_changed_at`, so the guard refuses any token issued earlier (tokens carry `iatMs`);
  - revokes every other refresh token;
  - closes the user's other open SSE streams on the next heartbeat;
  - gives the current device fresh cookies, so you stay signed in.
- Refresh and password change share an advisory lock, so they can never race.

### Note lifecycle and edit locks

**Composer flow.** There is no Save draft button. A draft saves itself a moment after typing stops only once it has a real title (3 or more characters) and some words, and again when the writer leaves the page. Typing a title alone creates nothing. The address stays on the editor while a draft saves, so the title and words never clear. Half written notes stay on the dashboard under **Unfinished notes** with **Continue writing**, and never go out on their own. **Post** is faded until there is a title and some words. Pressing it saves the text, uploads any picked photos, and calls `POST /notes/:id/queue`, which adds the note to the waiting room; the note does not enter the publish worker yet. **Send all** in the waiting room calls `POST /queue/post-all`, which gives each lined up note its own run on the publish worker. Untrusted writers land in review, where a moderator reads the text and its images and approves it; trusted writers and moderators go live straight away. A note waiting for review that nobody has opened yet shows **Update post** instead.

The server decides whether a writer may change a note and sends it on every note as `editable` and `lockReason`. The web app never guesses.

```mermaid
stateDiagram-v2
  [*] --> DRAFT: autosave once title and words exist
  DRAFT --> QUEUED: Post (adds to waiting room)
  FAILED --> QUEUED: retry
  QUEUED --> DRAFT: take out
  QUEUED --> PUBLISHING: Send all, its turn
  PUBLISHING --> PUBLISHED: trusted writer
  PUBLISHING --> PENDING_REVIEW: needs review
  PUBLISHING --> FAILED: did not send
  PENDING_REVIEW --> IN_REVIEW: moderator opens it (claim)
  IN_REVIEW --> PENDING_REVIEW: closed without deciding, or 15 min pass
  IN_REVIEW --> PUBLISHED: approve
  IN_REVIEW --> REJECTED: decline
```

| State                                | Writer can edit text | Writer can change images | Writer can                      | Lock reason  |
| ------------------------------------ | :------------------: | :----------------------: | ------------------------------- | ------------ |
| Draft                                |          ✓           |            ✓             | everything                      |              |
| Did not send (`FAILED`)              |          ✓           |            ✓             | everything, retry               |              |
| In the waiting room (`QUEUED`)       |                      |                          | take it out, then edit          | `QUEUED`     |
| Sending (`PUBLISHING`)               |                      |                          | wait                            | `PUBLISHING` |
| Waiting for review, nobody opened it |          ✓           |                          | polish the text, read, delete   |              |
| A moderator has it open              |                      |                          | read, delete                    | `IN_REVIEW`  |
| Declined (`REJECTED`)                |                      |                          | read, delete, start a new draft | `REVIEWED`   |
| Live (`PUBLISHED`)                   |                      |                          | read, delete, start a new draft | `PUBLISHED`  |
| Hidden by a moderator                |                      |                          | read the reason, delete         | `HIDDEN`     |
| Writer is banned                     |                      |                          | read                            | `BANNED`     |

- **Review claim.** Opening a note in the review sheet calls `POST /moderation/notes/:id/claim`. Closing it without a decision releases the claim. A claim that is never released lapses after `REVIEW_CLAIM_TTL_MS` (15 minutes). A decision, hide or unhide clears it.
- The edit is one conditional `UPDATE`, so a claim that lands at the same moment can never be overwritten by an edit. The writer gets `409 NOTE_IN_REVIEW` and the editor switches to the read view.
- The writer's open editor learns about a claim live through the `note.review_claim` SSE event.
- **Start a new draft from this** (`POST /notes/:id/duplicate`) copies title, text and kind into a fresh draft, so a declined note can be reworked without changing what the moderator reviewed.

### Bans

```mermaid
sequenceDiagram
  participant M as Moderator
  participant API
  participant DB as Postgres
  participant S as SSE
  participant U as Banned person

  M->>API: POST /moderation/users/:id/ban { message? }
  API->>DB: banned_at, ban_reason, banned_by
  API->>DB: queued notes go back to drafts
  API->>S: account.status
  S-->>U: banner appears, write buttons turn off
  U->>API: POST /notes/:id/comments
  API-->>U: 403 USER_BANNED
```

- One global guard refuses every write (`POST`, `PATCH`, `PUT`, `DELETE`) from a banned account with `403 USER_BANNED`. Sign in, sign out, refresh, profile and password stay open, so the person can still read and look after their account.
- Moderators can ban writers and readers. Admins can also ban moderators. Nobody can ban an admin or themselves (`403 BAN_NOT_ALLOWED`).
- The optional message is shown to the banned person in a banner on every page. Bans and unbans are written to the audit log.

### Dashboard overview

`GET /dashboard/overview` fills the whole dashboard in one call. Sections the role may not see come back as `null`.

| Section      | Who                   | Holds                                                                                                                              |
| ------------ | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `writing`    | writers               | counts by status, likes, comments and shares received, trust progress, waiting room, 14 day activity, recent notes                 |
| `moderation` | moderators and admins | waiting for review, open right now, hidden, banned people, reviewed today, oldest waiting note, 14 day reviews                     |
| `platform`   | admins                | people by role, banned, trusted, notes by kind, engagement, sign ups, and live health of Postgres, Redis, BullMQ and the scheduler |

Daily series use the reader's own timezone and fill empty days with zero.

---

## 🧾 Terminal logs

The API logs every moving part with one readable line, so you can tell at a glance whether it is fine. Passwords in URLs are masked.

**Startup banner**

```
✔ API         http://localhost:4000/api/v1  (readiness: http://localhost:4000/api/v1/health/ready)
✔ Web origin  http://localhost:3100
✔ Postgres    ok in 41 ms · 6/6 migrations applied · postgres://***@localhost:5433/emni
✔ Redis       ok in 7 ms · redis://localhost:6380 (main + sub)
✔ BullMQ      worker listening on notes-publish · concurrency 3 · max 5 jobs/1000 ms · 0 waiting, 0 active, 0 delayed, 0 failed, 0 paused
✔ Scheduler   on · recover (every 5 min), media-cleanup (hourly), announce (every 10 min)
✔ Cloudinary  configured
✔ Cache       enabled
```

| Part      | You will see                                                                                                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Redis     | `redis:main ready …`, `redis:sub …`, `redis:bullmq-worker …`; reconnects and errors (repeats grouped every 30 s)                                                                                                   |
| BullMQ    | job added (note, batch, position), active, completed with duration, failed with attempt x of y and the error code, stalled, drained                                                                                |
| Scheduler | `announce: lock acquired`, `announce: 2 notes announced in 120 ms`, `recover: 0 stuck, 1 chain restarted, 14 audit rows pruned`, `media cleanup: 3 orphans deleted`, or `skipped, another instance holds the lock` |
| SSE       | stream subscribe and unsubscribe; each message at `debug`                                                                                                                                                          |

Set `LOG_LEVEL=info` for less detail, `debug` for payloads. `LOG_PRETTY=false` switches to JSON lines for production.

---

## 🧯 Edge cases we handle

**Queue and publishing**

- A note removed from the waiting room at the last second is not published.
- A fast retry cannot be overwritten by the dying job's failure handler.
- `markActive` only moves notes that are still in a sendable state.
- The recovery cron never re-queues a note that was just published, and never treats a waiting or delayed job as stuck.
- A server restart mid batch: the recovery cron restarts the chain within 5 minutes.
- Final failures are never retried by the cron. The writer chooses **Retry**.
- Several sends of the same note share one BullMQ job id, so duplicates cannot pile up.

**Images**

- Path traversal in `publicId` (`..`) or ids outside `emni/tmp` are rejected, so nobody can take over or delete someone else's image.
- Wrong format, too large, or a fourth image each get their own error code.
- An upload that never finished is caught at publish time (`ATTACHMENT_UPLOAD_INCOMPLETE`).
- Images on an approved note cannot be swapped. Only the owner can remove an image.
- Orphan uploads are cleaned up after 24 hours.
- Cloudinary down, rate limited or wrong keys map to `STORAGE_UNAVAILABLE`, `STORAGE_RATE_LIMITED` and `STORAGE_AUTH_FAILED`. The first two retry; wrong keys do not.

**Moderation and visibility**

- Hidden notes disappear from feeds, reads, comments, likes, shares, the cache and the announcement bell. The writer still sees them with the reason.
- Review messages are private. Public reads always return `reviews: []`.
- Deleting an admin who left reviews keeps the reviews and shows "Former admin".
- Old posts are not announced when the feature first runs (migration backfills `announced_at`).

**Locks and bans**

- An edit and a moderator's claim can never race: the edit is one conditional `UPDATE`.
- A claim left open (closed tab, lost connection) lapses on its own after 15 minutes.
- Picking more than 3 images opens a chooser. Closing it keeps the first ones that fit and lets the rest go.
- A banned writer's waiting room is emptied back to drafts, so nothing of theirs goes out after the ban.
- A ban reaches the person's open tabs at once through SSE; any `403 USER_BANNED` also flips the app to read only.

**Accounts**

- Wrong current password returns `400 INVALID_CURRENT_PASSWORD`, not `401`, so the app does not sign you out.
- Timezone is never taken from the client. Unknown city in a multi zone country falls back to that country's most populous city.
- Environment is validated at boot. A bad `TRUST_THRESHOLD` stops the API with a clear message.
- Stale `AUTO_APPROVE` or `QUEUE_CAPACITY` values in an old `.env` are ignored.

**Interface**

- Long titles and words never overflow their boxes.
- No raw enum values, underscores or dashes in user facing copy (enforced by a unit test on `messages.ts`).
- Dates read like "11 Dec 2026".
- Cancelled requests do not surface as errors.
- Animations respect the system's reduced motion setting.

---

## 💬 Error messages

`packages/shared/src/messages.ts` is the single source of truth. Every API error has the same shape:

```json
{
  "error": {
    "code": "ATTACHMENT_TOO_LARGE",
    "userMessage": "This image is larger than 5 MB.",
    "hint": "Try a smaller image.",
    "requestId": "..."
  }
}
```

The `requestId` also appears in the server log and the audit log, so any message on screen can be traced to its log line.

| Group      | Codes                                                                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Images     | `ATTACHMENT_TOO_LARGE`, `ATTACHMENT_TYPE_NOT_ALLOWED`, `ATTACHMENT_LIMIT_REACHED`, `ATTACHMENT_UPLOAD_INCOMPLETE`, `MEDIA_NOT_CONFIGURED` |
| Storage    | `STORAGE_UNAVAILABLE`, `STORAGE_AUTH_FAILED`, `STORAGE_RATE_LIMITED`                                                                      |
| Publishing | `NOTE_CONTENT_INVALID`, `PUBLISH_TIMEOUT`, `JOB_FAILED`                                                                                   |
| Account    | `INVALID_CURRENT_PASSWORD`, `USER_BANNED`, `BAN_NOT_ALLOWED`                                                                              |
| Locks      | `NOTE_IN_REVIEW`, `NOTE_LOCKED`                                                                                                           |

---

## 🔌 API at a glance

Base URL: `/api/v1`. Tables use page pagination `{ data, pageInfo: { page, perPage, total, pageCount } }`. The public feed uses cursor pagination.

| Area             | Endpoints                                                                                                                                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Auth**         | `POST /auth/register` · `POST /auth/login` · `POST /auth/refresh` · `POST /auth/logout` · `GET /auth/csrf` · `GET /auth/me` · `PATCH /auth/me` · `PATCH /auth/password`                                                                                             |
| **Notes**        | `GET /notes/public` · `GET /notes/public/:id` · `GET /notes/mine` · `GET /notes/mine/counts` · `GET /notes/:id` · `GET /notes/:id/jobs` · `PATCH /notes/:id` · `DELETE /notes/:id` · `POST /notes/:id/post` · `POST /notes/:id/retry` · `POST /notes/:id/duplicate` |
| **Dashboard**    | `GET /dashboard/overview`                                                                                                                                                                                                                                           |
| **Images**       | `POST /media/sign` · `GET /notes/:id/attachments` · `POST /notes/:id/attachments` · `DELETE /notes/:id/attachments/:attachmentId`                                                                                                                                   |
| **Waiting room** | `GET /queue` · `GET /queue/snapshot` · `GET /queue/batch` · `POST /notes/:id/queue` · `DELETE /notes/:id/queue` · `PATCH /queue/:noteId/position` · `POST /queue/post-all`                                                                                          |
| **Moderation**   | `GET /moderation/pending` · `GET /moderation/hidden` · `POST /notes/:id/review` · `POST /moderation/notes/:id/hide` · `POST /moderation/notes/:id/unhide` · `POST /moderation/announce-now` · `POST/DELETE /moderation/notes/:id/claim`                             |
| **Bans**         | `GET /moderation/users` · `POST /moderation/users/:id/ban` · `POST /moderation/users/:id/unban`                                                                                                                                                                     |
| **Users**        | `GET /users` · `PATCH /users/:id/role` · `PATCH /users/:id/trust` · `DELETE /users/:id`                                                                                                                                                                             |
| **Audit**        | `GET /audit` · `GET /audit/actions`                                                                                                                                                                                                                                 |
| **Social**       | `GET/POST /notes/:id/comments` · `DELETE /comments/:id` · `/notes/:id/likes` · `/notes/:id/shares`                                                                                                                                                                  |
| **Live**         | `GET /events/stream` · `GET /events/public` · `GET /events/public/recent`                                                                                                                                                                                           |
| **Health**       | `GET /health` · `GET /health/ready`                                                                                                                                                                                                                                 |

---

## 🗺️ Web pages

| Path                                                 | Who                | Page                                         |
| ---------------------------------------------------- | ------------------ | -------------------------------------------- |
| `/`                                                  | everyone           | Public feed with Daily and Long read filters |
| `/notes/[id]`                                        | everyone           | Reading view with gallery, comments, likes   |
| `/login`, `/register`                                | guests             | Sign in and sign up                          |
| `/dashboard`                                         | writers            | Overview: KPIs, unfinished drafts, charts, moderation, health |
| `/dashboard/notes/new`, `/dashboard/notes/[id]/edit` | writers            | Editor with images                           |
| `/dashboard/queue`                                   | writers            | Waiting room: notes added with **Post**      |
| `/dashboard/posts`                                   | writers            | My posts log                                 |
| `/profile`                                           | signed in          | Profile, address, password                   |
| `/moderation/review`, `/moderation/hidden`           | moderators, admins | Moderation desk                              |
| `/moderation/users`                                  | moderators, admins | People: search, ban and unban                |
| `/admin/users`, `/admin/audit-log`                   | admins             | Users and audit log                          |
| `/admin/review`                                      |                    | Redirects to `/moderation/review`            |

---

## ⚙️ Environment variables

Copy `.env.example` to `.env`. **Never commit `.env`.**

| Variable                                                                                           | Default                            | Meaning                                                       |
| -------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------- |
| `API_PORT`                                                                                         | `4000`                             | API port                                                      |
| `WEB_ORIGIN`                                                                                       | `http://localhost:3100`            | Allowed CORS origin                                           |
| `POSTGRES_PASSWORD`                                                                                |                                    | Password for the Docker Postgres                              |
| `DATABASE_URL`                                                                                     | `postgres://…@localhost:5433/emni` | App connection (pooled on Neon)                               |
| `DIRECT_DATABASE_URL`                                                                              | same                               | Used by `drizzle-kit` only                                    |
| `REDIS_URL`                                                                                        | `redis://localhost:6380`           | Redis                                                         |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`                                                          |                                    | Long random strings                                           |
| `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL`                                                            | `15m`, `7d`                        | Token lifetimes                                               |
| `COOKIE_DOMAIN`, `COOKIE_SECURE`                                                                   | `localhost`, `false`               | Cookie settings (`true` behind HTTPS)                         |
| `TRUST_THRESHOLD`                                                                                  | `3`                                | Approvals before a writer is trusted (1 to 1000)              |
| `SCHEDULER_ENABLED`                                                                                | `true`                             | Turn all crons on or off                                      |
| `PUBLISH_SIMULATED_MS`                                                                             | `1200`                             | Simulated send time, so the animation is visible              |
| `PUBLISH_TIMEOUT_MS`                                                                               | `600000`                           | When the recovery cron treats a note as stuck                 |
| `PUBLISH_JOB_TIMEOUT_MS`                                                                           | `120000`                           | Time limit for one publish attempt                            |
| `AUDIT_RETENTION_DAYS`                                                                             | `30`                               | Audit prune window                                            |
| `CACHE_ENABLED`                                                                                    | `true`                             | Daily note cache                                              |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_UPLOAD_PRESET` | empty                              | Image storage. The signed preset's folder must be `emni/tmp`. |
| `LOG_LEVEL`, `LOG_PRETTY`                                                                          | `debug`, `true`                    | Logging                                                       |
| `NEXT_PUBLIC_API_URL`                                                                              | `http://localhost:4000/api/v1`     | Where the web app calls the API                               |

---

## 📜 Scripts

| Command                                        | What it does                                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `pnpm dev`                                     | One command start: env, Docker, migrations, seed, API + web, opens the browser               |
| `pnpm dev:apps`                                | Only API and web with watch (no checks)                                                      |
| `pnpm build`                                   | Production build of every package                                                            |
| `pnpm lint` · `pnpm typecheck` · `pnpm format` | Code quality                                                                                 |
| `pnpm test`                                    | Unit tests (Vitest)                                                                          |
| `pnpm test:smoke`                              | 191 checks against a running API (includes post, images, bans, locks, claims, dashboard)     |
| `pnpm test:e2e`                                | Playwright browser tests (starts its own API on 4000 and web on 3100, stop `pnpm dev` first) |
| `pnpm test:queue`                              | Queue timing check                                                                           |
| `pnpm db:up` · `pnpm db:down`                  | Start or stop Postgres and Redis                                                             |
| `pnpm db:generate`                             | Create a migration from schema changes                                                       |
| `pnpm db:migrate`                              | Apply migrations                                                                             |
| `pnpm db:seed`                                 | Demo accounts and notes (safe to run again)                                                  |

Fresh database (deletes all data): `docker compose down -v; pnpm db:up; pnpm db:migrate; pnpm db:seed`

---

## 🧪 Testing

| Check            | Command                         | Result                                       |
| ---------------- | ------------------------------- | -------------------------------------------- |
| Typecheck        | `pnpm typecheck`                | ✅ clean                                     |
| Lint             | `pnpm lint`                     | ✅ clean                                     |
| Unit tests       | `pnpm test`                     | ✅ 310 passing (shared 15, web 143, api 152) |
| Web build        | `pnpm --filter @emni/web build` | ✅                                           |
| Smoke (live API) | `pnpm test:smoke`               | ✅ 191 / 191                                 |
| Browser (E2E)    | `pnpm test:e2e`                 | ✅ 2 / 2                                     |

The smoke script signs up a throwaway writer, runs the whole lifecycle (auth, queue, worker, review, trust, hide, SSE, cache, images, audit), uploads and deletes one tiny test image, then deletes the writer. Demo data is never touched.

---

## 📁 Project layout

```
emni-blog/
├── apps/
│   ├── api/                    NestJS API
│   │   ├── drizzle/            SQL migrations + meta snapshots
│   │   └── src/
│   │       ├── common/         config, guards, logger, redis, timezone, ports
│   │       ├── database/       Drizzle schema and seed
│   │       └── modules/        auth, users, notes, attachments, media, queue,
│   │                           publishing, moderation, trust, reviews, announce,
│   │                           scheduler, events, cache, audit, comments,
│   │                           likes, shares, health, dashboard
│   └── web/                    Next.js app
│       └── src/
│           ├── app/            routes (public, dashboard, moderation, admin)
│           ├── components/     data-table, editor, media, send-desk,
│           │                   notifications, motion, ui
│           └── lib/            api client, labels, format, motion, events
├── packages/shared/            zod schemas, DTOs, messages, labels, constants
├── scripts/                    dev.mjs (one command start), smoke and queue timing
├── .vscode/                    recommended extensions, settings, dev task
├── e2e/                        Playwright tests
├── docs/                       attention log, naming decisions
└── docker-compose.yml          Postgres 16 + Redis 7
```

---

## 🗄️ Database and migrations

- Schema lives in `apps/api/src/database/schema.ts`.
- `pnpm db:generate` compares the schema with the latest snapshot and writes a new SQL file to `apps/api/drizzle/`.
- `apps/api/drizzle/meta/*_snapshot.json` are Drizzle's record of the schema after each migration. **Keep them and commit them.** Without them the next migration is generated wrong.
- Why **PostgreSQL**: related data, transactions, foreign keys and advisory locks keep publishing and sessions correct.
- Why **Drizzle**: full TypeScript types, SQL you can read, no code generation step, light at runtime.
- Why **Docker**: the same Postgres and Redis versions on every machine with one command.
- **Neon** works without code changes: use the pooled URL for `DATABASE_URL` and the direct URL for `DIRECT_DATABASE_URL`.

---

## 🩺 Troubleshooting

| Symptom                               | Fix                                                                                                                                     |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `password authentication failed`      | `DATABASE_URL` must match `POSTGRES_PASSWORD`. If you changed the password after the first start: `docker compose down -v; pnpm db:up`. |
| `pnpm dev` says Docker is not running | Start Docker Desktop, wait for the whale icon to settle, run `pnpm dev` again.                                                          |
| `pnpm dev` says a port is in use      | It prints the process and PID. Stop it (`Stop-Process -Id <PID>` in PowerShell), or close the other `pnpm dev`.                         |
| `EADDRINUSE`                          | Something already runs on 3100 or 4000. Stop it, or change `API_PORT`, `WEB_ORIGIN` and `NEXT_PUBLIC_API_URL` together.                 |
| Images say "not configured"           | Fill all four `CLOUDINARY_*` values and restart the API.                                                                                |
| Upload fails with a signature error   | The upload preset must be **signed** and its folder `emni/tmp`.                                                                         |
| Waiting room seems stuck              | The recovery cron fixes it within 5 minutes, or press **Retry** on the failed note.                                                     |
| Bell or progress never updates        | Check `/events/stream` or `/events/public` in the network tab. `WEB_ORIGIN` must match the web URL exactly.                             |
| Cache never hits                      | Only single Daily notes are cached.                                                                                                     |
| `next-env.d.ts` shows as changed      | The dev server rewrites it. Discard the change.                                                                                         |

---

## 🚢 Before going to production

- [ ] Raise the password minimum back to 8 in `packages/shared/src/schemas.ts` (lowered to 4 for the demo).
- [ ] Rotate every secret and the database password.
- [ ] Set `COOKIE_SECURE=true` and a real `COOKIE_DOMAIN`.
- [ ] Replace the simulated publish (`PUBLISH_SIMULATED_MS`) with a real target if needed.
- [ ] Set `LOG_PRETTY=false` for JSON logs.
- [ ] Remove or change the demo accounts.

---

## 👤 Author

**Hasin Ishrak**

Designed and built Emni Note: the API, the web app, the publishing pipeline and the moderation desk.
Issues and ideas are welcome on the repository.

<div align="center">

---

_Made with patience, one note at a time._

</div>
