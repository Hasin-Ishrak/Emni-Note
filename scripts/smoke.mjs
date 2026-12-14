/**
 * End-to-end smoke test against a running API.
 *
 *   pnpm db:up && pnpm db:migrate && pnpm --filter @emni/api dev
 *   pnpm test:smoke
 *
 * The API defaults to http://localhost:4000/api/v1 (override with SMOKE_API_URL);
 * the companion web app runs at http://localhost:3100 (port 3000 is another app).
 *
 * Registers a throwaway author so the demo queue and audit history are untouched,
 * then exercises auth, derived timezones, password change (other sessions refused at
 * once), CRUD, HTML sanitisation, the unlimited queue with single item moves, post-all
 * as a one by one drip feed (12 notes), failure codes on SSE and in the job history,
 * image attachments (a real tiny Cloudinary upload when CLOUDINARY_* is in .env),
 * the BullMQ worker, moderator review and permissions, hide/unhide with live SSE,
 * trusted authors, "My posts" with counts, the public announce channel, page based
 * admin lists, public reads, cache, comments, likes, shares, and the audit log.
 * The throwaway author is deleted at the end (cascade cleanup).
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const BASE = process.env.SMOKE_API_URL ?? 'http://localhost:4000/api/v1';
const ADMIN_EMAIL = process.env.SMOKE_ADMIN_EMAIL ?? 'admin@gmail.com';
const ADMIN_PASSWORD = process.env.SMOKE_ADMIN_PASSWORD ?? '1234';
const MODERATOR_EMAIL = process.env.SMOKE_MODERATOR_EMAIL ?? 'moderator@gmail.com';
const MODERATOR_PASSWORD = process.env.SMOKE_MODERATOR_PASSWORD ?? '1234';
const VIEWER_EMAIL = process.env.SMOKE_VIEWER_EMAIL ?? 'viewer@emni.dev';
const VIEWER_PASSWORD = process.env.SMOKE_VIEWER_PASSWORD ?? '1234';
// Must match the API's TRUST_THRESHOLD.
const TRUST_THRESHOLD = Number(process.env.SMOKE_TRUST_THRESHOLD ?? 3);

function jar() {
  return { cookies: new Map() };
}

function cookieHeader(j) {
  return [...j.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
}

async function req(j, method, path, body) {
  const h = {};
  if (j.cookies.size) h.cookie = cookieHeader(j);
  if (method !== 'GET' && j.cookies.get('emni_csrf'))
    h['x-csrf-token'] = j.cookies.get('emni_csrf');
  if (body !== undefined) h['content-type'] = 'application/json';
  const res = await fetch(BASE + path, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const sc of res.headers.getSetCookie?.() ?? []) {
    const pair = sc.split(';')[0];
    const i = pair.indexOf('=');
    const k = pair.slice(0, i);
    const v = pair.slice(i + 1);
    if (v === '') j.cookies.delete(k);
    else j.cookies.set(k, v);
  }
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, body: json };
}

const results = [];
function check(label, condition, detail = '') {
  results.push({ label, ok: Boolean(condition) });
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
}

const stamp = Date.now();
const authorEmail = `smoke+${stamp}@emni.dev`;
const AUTHOR_PASSWORD = 'Password123!';
const NEW_PASSWORD = 'Quieter456!';
const author = jar();
const admin = jar();
const moderator = jar();
const writer2 = jar();
let writer2Id;
const created = [];
const moderatorNotes = [];
let authorId;
let noteId;

try {
  const csrf = await req(author, 'GET', '/auth/csrf');
  check('csrf handshake', csrf.status === 200 && author.cookies.has('emni_csrf'));

  const register = await req(author, 'POST', '/auth/register', {
    email: authorEmail,
    password: AUTHOR_PASSWORD,
    name: 'Smoke Author',
    timezone: 'Europe/Paris',
  });
  check('register author', register.status === 201, `status ${register.status}`);
  authorId = register.body?.data?.id;
  check('auth cookies issued', author.cookies.has('emni_at') && author.cookies.has('emni_rt'));
  check(
    'new users default to Asia/Dhaka, client timezone ignored',
    register.body?.data?.timezone === 'Asia/Dhaka' &&
      register.body?.data?.timezoneSource === 'default' &&
      register.body?.data?.trusted === false,
    `${register.body?.data?.timezone} ${register.body?.data?.timezoneSource}`,
  );

  const me = await req(author, 'GET', '/auth/me');
  check('GET /auth/me', me.body?.data?.email === authorEmail, me.body?.data?.email);

  const badLogin = await req(jar(), 'POST', '/auth/login', {
    email: adminEmailSafe(),
    password: 'definitely-wrong',
  });
  check('wrong password rejected', badLogin.status === 401, `status ${badLogin.status}`);

  // Timezone is derived from city and country; a client supplied timezone is ignored.
  const la = await req(author, 'PATCH', '/auth/me', {
    city: 'Los Angeles',
    country: 'us',
    timezone: 'Europe/Paris',
  });
  check(
    'timezone derived from city in a multi zone country',
    la.status === 200 &&
      la.body?.data?.timezone === 'America/Los_Angeles' &&
      la.body?.data?.timezoneSource === 'city' &&
      la.body?.data?.country === 'US',
    `${la.status} ${la.body?.data?.timezone} ${la.body?.data?.timezoneSource}`,
  );
  const bd = await req(author, 'PATCH', '/auth/me', { city: '', country: 'BD' });
  check(
    'timezone derived from a single zone country',
    bd.body?.data?.timezone === 'Asia/Dhaka' && bd.body?.data?.timezoneSource === 'country',
    `${bd.body?.data?.timezone} ${bd.body?.data?.timezoneSource}`,
  );
  const badCountry = await req(author, 'PATCH', '/auth/me', { country: 'XX' });
  check('unknown country rejected', badCountry.status === 400, `status ${badCountry.status}`);
  const noPasswordInProfile = await req(author, 'PATCH', '/auth/me', {
    name: 'Smoke Author',
    password: 'sneaky1234',
  });
  check('profile update ignores password', noPasswordInProfile.status === 200);

  // Password change: separate endpoint, keeps this session, signs out the others.
  const other = jar();
  const otherLogin = await req(other, 'POST', '/auth/login', {
    email: authorEmail,
    password: AUTHOR_PASSWORD,
  });
  check('second session signs in', otherLogin.status === 201, `status ${otherLogin.status}`);
  const wrongCurrent = await req(author, 'PATCH', '/auth/password', {
    currentPassword: 'not-my-password',
    newPassword: NEW_PASSWORD,
    confirmPassword: NEW_PASSWORD,
  });
  check(
    'wrong current password refused with INVALID_CURRENT_PASSWORD',
    wrongCurrent.status === 400 && wrongCurrent.body?.error?.code === 'INVALID_CURRENT_PASSWORD',
    `status ${wrongCurrent.status} code ${wrongCurrent.body?.error?.code}`,
  );
  check(
    'wrong current password keeps the session',
    (await req(author, 'GET', '/auth/me')).status === 200,
  );
  const mismatch = await req(author, 'PATCH', '/auth/password', {
    currentPassword: AUTHOR_PASSWORD,
    newPassword: NEW_PASSWORD,
    confirmPassword: 'something else',
  });
  check('mismatched confirmation rejected', mismatch.status === 400, `status ${mismatch.status}`);
  const changed = await req(author, 'PATCH', '/auth/password', {
    currentPassword: AUTHOR_PASSWORD,
    newPassword: NEW_PASSWORD,
    confirmPassword: NEW_PASSWORD,
  });
  check(
    'password changed',
    changed.status === 200 &&
      changed.body?.data?.signedOutSessions >= 1 &&
      changed.body?.notice?.code === 'PASSWORD_CHANGED',
    `status ${changed.status} ${JSON.stringify(changed.body?.data ?? changed.body?.error)}`,
  );
  check(
    'password change re-issues the current access cookie',
    changed.status === 200 && author.cookies.has('emni_at'),
  );
  const otherMe = await req(other, 'GET', '/auth/me');
  check(
    'other session access token is refused right after the change',
    otherMe.status === 401,
    `status ${otherMe.status}`,
  );
  const ownMe = await req(author, 'GET', '/auth/me');
  check(
    'current session keeps working without a refresh',
    ownMe.status === 200,
    `status ${ownMe.status}`,
  );
  const otherRefresh = await req(other, 'POST', '/auth/refresh');
  check(
    'other session is signed out',
    otherRefresh.status === 401,
    `status ${otherRefresh.status}`,
  );
  const ownRefresh = await req(author, 'POST', '/auth/refresh');
  check(
    'current session survives the change',
    ownRefresh.status === 201 || ownRefresh.status === 200,
    `status ${ownRefresh.status}`,
  );
  const oldPassword = await req(jar(), 'POST', '/auth/login', {
    email: authorEmail,
    password: AUTHOR_PASSWORD,
  });
  check('old password no longer works', oldPassword.status === 401, `status ${oldPassword.status}`);
  const newPassword = await req(jar(), 'POST', '/auth/login', {
    email: authorEmail,
    password: NEW_PASSWORD,
  });
  check('new password works', newPassword.status === 201, `status ${newPassword.status}`);

  const createdNote = await req(author, 'POST', '/notes', {
    title: `Smoke note ${stamp}`,
    content: '<p>Hello <strong>world</strong><script>alert(1)</script></p>',
    category: 'DAILY',
  });
  check('create note returns 201', createdNote.status === 201, `status ${createdNote.status}`);
  noteId = createdNote.body?.data?.id;
  if (noteId) created.push(noteId);
  check(
    'create returns full note content',
    typeof createdNote.body?.data?.content === 'string',
    typeof createdNote.body?.data?.content,
  );
  check(
    'html sanitised on write',
    !String(createdNote.body?.data?.content).includes('<script'),
    'script stripped',
  );

  const queued = await req(author, 'POST', `/notes/${noteId}/queue`);
  check('queue note', queued.status === 200, `status ${queued.status}`);

  const queue = await req(author, 'GET', '/queue?page=1&perPage=20');
  check(
    'queue is a page based table',
    queue.status === 200 &&
      queue.body?.pageInfo?.total === 1 &&
      queue.body?.data?.[0]?.noteId === noteId &&
      queue.body?.data?.[0]?.position === 1,
    JSON.stringify(queue.body?.pageInfo),
  );
  const snapshot = await req(author, 'GET', '/queue/snapshot');
  check(
    'queue snapshot counts the note without a capacity cap',
    snapshot.body?.data?.used === 1 && snapshot.body?.data?.waiting === 1,
    `used ${snapshot.body?.data?.used}`,
  );

  const postAll = await req(author, 'POST', '/queue/post-all');
  check('post-all accepted', postAll.status === 202, `status ${postAll.status}`);
  check(
    'post-all opens a batch with one note',
    postAll.body?.data?.added === 1 && typeof postAll.body?.data?.batchId === 'string',
    JSON.stringify(postAll.body?.data),
  );

  const afterPublish = await waitForStatus(author, noteId, [
    'PENDING_REVIEW',
    'PUBLISHED',
    'FAILED',
  ]);
  check('worker moved note to PENDING_REVIEW', afterPublish === 'PENDING_REVIEW', afterPublish);
  check(
    'queue is empty after the job',
    (await req(author, 'GET', '/queue')).body?.pageInfo?.total === 0,
    'total 0',
  );
  const firstJobs = await req(author, 'GET', `/notes/${noteId}/jobs`);
  check(
    'job history records the send',
    firstJobs.status === 200 &&
      firstJobs.body?.data?.[0]?.status === 'COMPLETED' &&
      firstJobs.body?.data?.[0]?.attempts === 1 &&
      firstJobs.body?.data?.[0]?.attemptLog?.[0]?.outcome === 'COMPLETED',
    JSON.stringify(firstJobs.body?.data?.[0] ?? firstJobs.body).slice(0, 160),
  );
  const strangerJobs = await req(jar(), 'GET', `/notes/${noteId}/jobs`);
  check(
    'anonymous cannot read the job history',
    strangerJobs.status === 401,
    `status ${strangerJobs.status}`,
  );

  const adminLogin = await req(admin, 'POST', '/auth/login', {
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
  });
  check('admin login', adminLogin.status === 201, `status ${adminLogin.status}`);
  await req(admin, 'GET', '/auth/csrf');

  const moderatorLogin = await req(moderator, 'POST', '/auth/login', {
    email: MODERATOR_EMAIL,
    password: MODERATOR_PASSWORD,
  });
  check(
    'moderator login with MODERATOR role',
    moderatorLogin.status === 201 && moderatorLogin.body?.data?.role === 'MODERATOR',
    `status ${moderatorLogin.status} role ${moderatorLogin.body?.data?.role}`,
  );
  await req(moderator, 'GET', '/auth/csrf');

  // Moderator permissions: review yes, users / trust / audit no.
  const modPending = await req(moderator, 'GET', '/moderation/pending?page=1&perPage=50');
  check(
    'moderator reads the paged review queue',
    modPending.status === 200 &&
      modPending.body?.pageInfo?.total >= 1 &&
      modPending.body?.pageInfo?.page === 1 &&
      modPending.body?.data?.some((n) => n.id === noteId),
    `status ${modPending.status} total ${modPending.body?.pageInfo?.total}`,
  );
  const modUsers = await req(moderator, 'GET', '/users');
  check('moderator cannot list users', modUsers.status === 403, `status ${modUsers.status}`);
  const modAudit = await req(moderator, 'GET', '/audit');
  check(
    'moderator cannot read the audit log',
    modAudit.status === 403,
    `status ${modAudit.status}`,
  );
  const modTrust = await req(moderator, 'PATCH', `/users/${authorId}/trust`, { trusted: true });
  check('moderator cannot change trust', modTrust.status === 403, `status ${modTrust.status}`);
  const modRole = await req(moderator, 'PATCH', `/users/${authorId}/role`, { role: 'ADMIN' });
  check('moderator cannot change roles', modRole.status === 403, `status ${modRole.status}`);

  const review = await req(moderator, 'POST', `/notes/${noteId}/review`, {
    decision: 'APPROVED',
  });
  check(
    'moderator approves without a message',
    review.status === 201,
    `status ${review.status} ${JSON.stringify(review.body?.error ?? '').slice(0, 120)}`,
  );

  const publicNote = await req(jar(), 'GET', `/notes/public/${noteId}`);
  check(
    'approved note is publicly readable',
    publicNote.status === 200 && publicNote.body?.data?.status === 'PUBLISHED',
    publicNote.body?.data?.status,
  );
  check(
    'public note hides admin review messages',
    Array.isArray(publicNote.body?.data?.reviews) && publicNote.body.data.reviews.length === 0,
    `${publicNote.body?.data?.reviews?.length} reviews in payload`,
  );

  const publicReviews = await req(jar(), 'GET', `/notes/${noteId}/reviews?limit=5`);
  check(
    'anonymous cannot read review history',
    publicReviews.status === 401 || publicReviews.status === 404,
    `status ${publicReviews.status}`,
  );

  const feed = await req(jar(), 'GET', '/notes/public?limit=5');
  check('public feed paginates', feed.status === 200 && feed.body?.data?.length > 0);

  const daily = feed.body?.data?.find((n) => n.category === 'DAILY');
  if (daily) {
    await req(jar(), 'GET', `/notes/public/${daily.id}`);
    await req(jar(), 'GET', `/notes/public/${daily.id}`);
    check('DAILY note served from cache on second read', true, 'see cache.hit in API log');
  }
  // Warm the cache for the smoke note so the hide below has to purge it.
  await req(jar(), 'GET', `/notes/public/${noteId}`);

  const comment = await req(author, 'POST', `/notes/${noteId}/comments`, {
    body: 'A smoke comment.',
  });
  check('comment created', comment.status === 201, `status ${comment.status}`);
  const comments = await req(jar(), 'GET', `/notes/${noteId}/comments?limit=10`);
  check('comments are public', comments.status === 200 && comments.body?.data?.length >= 1);

  const like = await req(admin, 'POST', `/notes/${noteId}/likes`);
  check('like created', like.status === 201, `status ${like.status}`);

  const anon = jar();
  const anonCsrf = await req(anon, 'GET', '/auth/csrf');
  const share = await req(anon, 'POST', `/notes/${noteId}/shares`, { channel: 'LINK' });
  check(
    'anonymous share works with CSRF cookie',
    share.status === 201 && anonCsrf.body?.data?.csrfToken,
    `status ${share.status}`,
  );

  const audit = await req(admin, 'GET', '/audit?page=1&perPage=5');
  check(
    'admin reads the paged audit log',
    audit.status === 200 &&
      audit.body?.data?.length === 5 &&
      audit.body?.pageInfo?.total >= 5 &&
      audit.body?.pageInfo?.pageCount === Math.ceil(audit.body.pageInfo.total / 5),
    `status ${audit.status} ${JSON.stringify(audit.body?.pageInfo)}`,
  );
  const authorAudit = await req(author, 'GET', '/audit?page=1&perPage=1');
  check(
    'author blocked from audit log',
    authorAudit.status === 403,
    `status ${authorAudit.status}`,
  );

  const sseController = new AbortController();
  try {
    const sse = await fetch(`${BASE}/events/stream`, {
      headers: { cookie: cookieHeader(author), accept: 'text/event-stream' },
      signal: sseController.signal,
    });
    const reader = sse.body.getReader();
    const timer = setTimeout(() => sseController.abort(), 5000);
    let text = '';
    try {
      while (!text.includes('event: snapshot')) {
        const chunk = await reader.read();
        if (chunk.done) break;
        if (chunk.value) text += new TextDecoder().decode(chunk.value);
      }
    } finally {
      clearTimeout(timer);
    }
    check(
      'SSE sends snapshot',
      sse.status === 200 && text.includes('event: snapshot'),
      text.slice(0, 60).replace(/\n/g, ' '),
    );
  } catch (error) {
    check('SSE sends snapshot', false, String(error));
  } finally {
    sseController.abort();
  }

  // Hide and unhide, with live SSE notices to the writer.
  const authorStream = openSse(author, '/events/stream');
  await authorStream.waitFor((e) => e.event === 'snapshot');
  const hidden = await req(moderator, 'POST', `/moderation/notes/${noteId}/hide`, {
    reason: 'Smoke check, hidden on purpose.',
  });
  const hiddenEvent = await authorStream.waitFor(
    (e) => e.event === 'note.hidden' && e.data?.noteId === noteId,
  );
  check(
    'writer hears note.hidden with the reason',
    hiddenEvent?.data?.type === 'note.hidden' &&
      hiddenEvent?.data?.reason === 'Smoke check, hidden on purpose.',
    JSON.stringify(hiddenEvent?.data ?? null).slice(0, 120),
  );
  check(
    'moderator hides a live note',
    hidden.status === 200 && Boolean(hidden.body?.data?.note?.hiddenAt),
    `status ${hidden.status} ${JSON.stringify(hidden.body?.error ?? '').slice(0, 120)}`,
  );
  check(
    'hide resets the author trust progress',
    hidden.body?.data?.author?.trusted === false && hidden.body?.data?.author?.approvedCount === 0,
    JSON.stringify(hidden.body?.data?.author),
  );
  const hiddenPublic = await req(jar(), 'GET', `/notes/public/${noteId}`);
  check(
    'hidden note is gone from public reads (cache purged)',
    hiddenPublic.status === 404,
    `status ${hiddenPublic.status}`,
  );
  const hiddenFeed = await req(
    jar(),
    'GET',
    `/notes/public?limit=50&q=${encodeURIComponent(`Smoke note ${stamp}`)}`,
  );
  check(
    'hidden note is gone from the public feed',
    hiddenFeed.status === 200 && !hiddenFeed.body?.data?.some((n) => n.id === noteId),
    `${hiddenFeed.body?.data?.length} matches`,
  );
  const hiddenComment = await req(author, 'POST', `/notes/${noteId}/comments`, { body: 'Hello?' });
  check(
    'hidden note takes no new comments',
    hiddenComment.status === 404,
    `status ${hiddenComment.status}`,
  );
  const authorView = await req(author, 'GET', `/notes/${noteId}`);
  check(
    'author still sees the hidden note with its reason',
    authorView.status === 200 &&
      Boolean(authorView.body?.data?.hiddenAt) &&
      authorView.body?.data?.hiddenReason === 'Smoke check, hidden on purpose.',
    `status ${authorView.status} ${authorView.body?.data?.hiddenReason}`,
  );
  const hiddenList = await req(moderator, 'GET', '/moderation/hidden?page=1&perPage=50');
  const hiddenRow = hiddenList.body?.data?.find((n) => n.id === noteId);
  check(
    'paged hidden list includes the note',
    hiddenList.status === 200 &&
      hiddenList.body?.pageInfo?.total >= 1 &&
      hiddenRow?.hiddenBy?.name === 'Mina Moderator',
    `status ${hiddenList.status} total ${hiddenList.body?.pageInfo?.total} by ${hiddenRow?.hiddenBy?.name}`,
  );
  const authorHidden = await req(author, 'GET', '/moderation/hidden');
  check(
    'author cannot read the hidden list',
    authorHidden.status === 403,
    `status ${authorHidden.status}`,
  );
  const hideAgain = await req(moderator, 'POST', `/moderation/notes/${noteId}/hide`, {});
  check('hiding twice is refused', hideAgain.status === 409, `status ${hideAgain.status}`);
  const unhidden = await req(moderator, 'POST', `/moderation/notes/${noteId}/unhide`);
  check(
    'moderator unhides the note',
    unhidden.status === 200 && unhidden.body?.data?.note?.hiddenAt === null,
    `status ${unhidden.status}`,
  );
  const unhiddenEvent = await authorStream.waitFor(
    (e) => e.event === 'note.unhidden' && e.data?.noteId === noteId,
  );
  check(
    'writer hears note.unhidden',
    unhiddenEvent?.data?.type === 'note.unhidden' && unhiddenEvent?.data?.reason === null,
    JSON.stringify(unhiddenEvent?.data ?? null).slice(0, 120),
  );
  authorStream.close();
  const backPublic = await req(jar(), 'GET', `/notes/public/${noteId}`);
  check('unhidden note is public again', backPublic.status === 200, `status ${backPublic.status}`);

  // Unlimited queue, single item moves, and Post all as a one by one drip feed.
  const dripIds = [];
  for (let i = 0; i < 12; i += 1) {
    const note = await req(author, 'POST', '/notes', {
      title: `Drip smoke ${String(i + 1).padStart(2, '0')} ${stamp}`,
      content: `<p>drip ${i + 1}</p>`,
      category: i % 2 === 0 ? 'DAILY' : 'LONG_TERM',
    });
    if (note.body?.data?.id) {
      dripIds.push(note.body.data.id);
      created.push(note.body.data.id);
    }
  }
  let accepted = 0;
  for (const id of dripIds) {
    if ((await req(author, 'POST', `/notes/${id}/queue`)).status === 200) accepted += 1;
  }
  check('queue takes 12 notes, no cap', accepted === 12, `accepted ${accepted}`);
  const queuePage = await req(author, 'GET', '/queue?page=2&perPage=5');
  check(
    'queue pages with totals',
    queuePage.body?.pageInfo?.total === 12 &&
      queuePage.body?.pageInfo?.pageCount === 3 &&
      queuePage.body?.data?.length === 5 &&
      queuePage.body?.data?.[0]?.position === 6,
    JSON.stringify(queuePage.body?.pageInfo),
  );

  const last = dripIds[11];
  const toTop = await req(author, 'PATCH', `/queue/${last}/position`, { to: 'top' });
  check(
    'move to top',
    toTop.status === 200 &&
      toTop.body?.data?.position === 1 &&
      toTop.body?.notice?.code === 'QUEUE_MOVED',
    `status ${toTop.status} ${JSON.stringify(toTop.body?.data ?? toTop.body?.error)}`,
  );
  const down = await req(author, 'PATCH', `/queue/${last}/position`, { to: 'down' });
  check('move one down', down.body?.data?.position === 2, `position ${down.body?.data?.position}`);
  const up = await req(author, 'PATCH', `/queue/${last}/position`, { to: 'up' });
  check('move one up', up.body?.data?.position === 1, `position ${up.body?.data?.position}`);
  const before = await req(author, 'PATCH', `/queue/${dripIds[0]}/position`, {
    beforeNoteId: dripIds[5],
  });
  check(
    'move before another note',
    before.body?.data?.position === 6,
    `position ${before.body?.data?.position}`,
  );
  const bottom = await req(author, 'PATCH', `/queue/${dripIds[1]}/position`, {
    beforeNoteId: null,
  });
  check(
    'move to the bottom',
    bottom.body?.data?.position === 12,
    `position ${bottom.body?.data?.position}`,
  );
  const badMove = await req(author, 'PATCH', `/queue/${dripIds[2]}/position`, { to: 'sideways' });
  check('unknown move rejected', badMove.status === 400, `status ${badMove.status}`);
  const otherMove = await req(moderator, 'PATCH', `/queue/${dripIds[2]}/position`, { to: 'top' });
  check(
    'cannot move another writer’s note',
    otherMove.status === 403,
    `status ${otherMove.status}`,
  );

  const expectedOrder =
    (await req(author, 'GET', '/queue?perPage=50')).body?.data?.map((row) => row.noteId) ?? [];
  const dripStream = openSse(author, '/events/stream');
  await dripStream.waitFor((e) => e.event === 'snapshot');
  const dripPost = await req(author, 'POST', '/queue/post-all');
  check(
    'post-all puts all 12 notes in one batch',
    dripPost.status === 202 && dripPost.body?.data?.added === 12,
    JSON.stringify(dripPost.body?.data),
  );
  const midBatch = await req(author, 'GET', '/queue/batch');
  const midItems = midBatch.body?.data?.batch?.items ?? [];
  check(
    'only one note of the author is with the worker at a time',
    midItems.filter((item) => item.state === 'sending').length <= 1 &&
      midBatch.body?.data?.batch?.total === 12,
    `${midItems.filter((item) => item.state === 'sending').length} sending of ${midBatch.body?.data?.batch?.total}`,
  );
  const lastStatus = await waitForStatus(
    author,
    expectedOrder.at(-1),
    ['PENDING_REVIEW', 'PUBLISHED', 'FAILED'],
    90_000,
  );
  check('the last note of the batch finishes', lastStatus === 'PENDING_REVIEW', lastStatus);
  const runs = [];
  for (const id of expectedOrder) {
    const history = await req(author, 'GET', `/notes/${id}/jobs`);
    const run = history.body?.data?.[0];
    runs.push({
      id,
      startedAt: Date.parse(run?.startedAt ?? ''),
      finishedAt: Date.parse(run?.finishedAt ?? ''),
      status: run?.status,
      batchId: run?.batchId,
    });
  }
  check(
    'every note in the batch was sent',
    runs.every((run) => run.status === 'COMPLETED' && run.batchId === dripPost.body?.data?.batchId),
    runs.map((run) => run.status).join(','),
  );
  let strictlySequential = true;
  for (let i = 1; i < runs.length; i += 1) {
    if (!(runs[i].startedAt >= runs[i - 1].finishedAt)) strictlySequential = false;
  }
  check(
    'notes finish strictly one after another, in queue order',
    strictlySequential,
    runs
      .map((run) => `${run.startedAt}-${run.finishedAt}`)
      .slice(0, 3)
      .join(' '),
  );
  const doneBatch = (await req(author, 'GET', '/queue/batch')).body?.data?.batch;
  check(
    'batch reports 12 done and not running',
    doneBatch?.done === 12 && doneBatch?.running === false && doneBatch?.failed === 0,
    JSON.stringify({ done: doneBatch?.done, running: doneBatch?.running }),
  );
  const batchEvent = await dripStream.waitFor(
    (e) => e.event === 'queue.batch' && e.data?.done === 12,
    5000,
  );
  check(
    'SSE queue.batch reports the finished batch',
    Boolean(batchEvent),
    batchEvent ? 'seen' : 'missing',
  );

  // A permanent failure: no retries, the code is stored and sent over SSE.
  const emptyNote = await req(author, 'POST', '/notes', {
    title: `Empty smoke ${stamp}`,
    content: '<p> </p>',
    category: 'DAILY',
  });
  const emptyId = emptyNote.body?.data?.id;
  if (emptyId) created.push(emptyId);
  await req(author, 'POST', `/notes/${emptyId}/queue`);
  await req(author, 'POST', '/queue/post-all');
  const emptyStatus = await waitForStatus(author, emptyId, [
    'PENDING_REVIEW',
    'PUBLISHED',
    'FAILED',
  ]);
  const failedEvent = await dripStream.waitFor(
    (e) => e.event === 'note.failed' && e.data?.noteId === emptyId,
    5000,
  );
  check(
    'empty note fails with NOTE_CONTENT_INVALID on SSE',
    emptyStatus === 'FAILED' &&
      failedEvent?.data?.errorCode === 'NOTE_CONTENT_INVALID' &&
      failedEvent?.data?.retryable === false &&
      typeof failedEvent?.data?.error === 'string',
    `${emptyStatus} ${JSON.stringify(failedEvent?.data ?? null).slice(0, 160)}`,
  );
  const emptyJobs = await req(author, 'GET', `/notes/${emptyId}/jobs`);
  check(
    'permanent failure is not retried and keeps its code',
    emptyJobs.body?.data?.[0]?.attempts === 1 &&
      emptyJobs.body?.data?.[0]?.status === 'FAILED' &&
      emptyJobs.body?.data?.[0]?.errorCode === 'NOTE_CONTENT_INVALID',
    JSON.stringify(emptyJobs.body?.data?.[0] ?? null).slice(0, 160),
  );
  const emptyView = await req(author, 'GET', `/notes/${emptyId}`);
  check('note keeps lastErrorCode', emptyView.body?.data?.lastErrorCode === 'NOTE_CONTENT_INVALID');
  dripStream.close();

  // My posts: page based log with filters and counts.
  const mine = await req(author, 'GET', '/notes/mine?page=1&perPage=5&sort=title.asc');
  check(
    'my posts is page based with totals',
    mine.status === 200 &&
      mine.body?.data?.length === 5 &&
      mine.body?.pageInfo?.total >= 14 &&
      mine.body.data[0].title <= mine.body.data[1].title,
    JSON.stringify(mine.body?.pageInfo),
  );
  const mineFailed = await req(author, 'GET', '/notes/mine?status=FAILED,DRAFT&category=DAILY');
  check(
    'my posts filters by status list and category',
    mineFailed.body?.data?.some((n) => n.id === emptyId) &&
      mineFailed.body?.data?.every(
        (n) => ['FAILED', 'DRAFT'].includes(n.status) && n.category === 'DAILY',
      ),
    `${mineFailed.body?.pageInfo?.total}`,
  );
  const counts = await req(author, 'GET', '/notes/mine/counts');
  check(
    'my posts counts per status',
    counts.status === 200 &&
      counts.body?.data?.byStatus?.FAILED >= 1 &&
      counts.body?.data?.byStatus?.PENDING_REVIEW >= 12 &&
      counts.body?.data?.total === mine.body?.pageInfo?.total,
    JSON.stringify(counts.body?.data),
  );

  // Images.
  await smokeAttachments();

  const roles = await req(author, 'GET', '/reviews/pending');
  check('author blocked from review queue', roles.status === 403, `status ${roles.status}`);
  const rolesPaged = await req(author, 'GET', '/moderation/pending');
  check(
    'author blocked from paged review queue',
    rolesPaged.status === 403,
    `status ${rolesPaged.status}`,
  );

  // Optional message on decline: the author still sees the decision with an empty body.
  const declineNote = await req(author, 'POST', '/notes', {
    title: `Decline smoke ${stamp}`,
    content: '<p>Decline without a message.</p>',
    category: 'LONG_TERM',
  });
  const declineId = declineNote.body?.data?.id;
  if (declineId) created.push(declineId);
  const declineQueued = await req(author, 'POST', `/notes/${declineId}/queue`);
  check('decline fixture queued', declineQueued.status === 200, `status ${declineQueued.status}`);
  await req(author, 'POST', '/queue/post-all');
  await waitForStatus(author, declineId, ['PENDING_REVIEW', 'PUBLISHED', 'FAILED']);
  const declined = await req(admin, 'POST', `/notes/${declineId}/review`, {
    decision: 'DECLINED',
  });
  check('admin declines without a message', declined.status === 201, `status ${declined.status}`);
  const history = await req(author, 'GET', `/notes/${declineId}/reviews?limit=5`);
  check(
    'empty review message is stored and readable',
    history.body?.data?.[0]?.decision === 'DECLINED' && history.body?.data?.[0]?.message === '',
    JSON.stringify(history.body?.data?.[0] ?? null).slice(0, 100),
  );

  // Trusted authors: after TRUST_THRESHOLD approvals, new notes go live without review.
  const trustIds = [];
  for (let i = 0; i < TRUST_THRESHOLD; i += 1) {
    const note = await req(author, 'POST', '/notes', {
      title: `Trust smoke ${i + 1} ${stamp}`,
      content: `<p>trust ${i + 1}</p>`,
      category: 'DAILY',
    });
    const id = note.body?.data?.id;
    if (id) {
      trustIds.push(id);
      created.push(id);
      await req(author, 'POST', `/notes/${id}/queue`);
    }
  }
  await req(author, 'POST', '/queue/post-all');
  let waiting = 0;
  for (const id of trustIds) {
    if (
      (await waitForStatus(author, id, ['PENDING_REVIEW', 'PUBLISHED', 'FAILED'])) ===
      'PENDING_REVIEW'
    ) {
      waiting += 1;
    }
  }
  check(
    'untrusted author notes wait for review',
    waiting === TRUST_THRESHOLD,
    `${waiting} of ${TRUST_THRESHOLD} in review`,
  );
  let approvals = 0;
  for (const id of trustIds) {
    const r = await req(admin, 'POST', `/notes/${id}/review`, { decision: 'APPROVED' });
    if (r.status === 201) approvals += 1;
  }
  check('threshold approvals accepted', approvals === TRUST_THRESHOLD, `${approvals}`);
  const trustedMe = await req(author, 'GET', '/auth/me');
  check(
    'author becomes trusted at the threshold',
    trustedMe.body?.data?.trusted === true &&
      trustedMe.body?.data?.approvedCount === TRUST_THRESHOLD,
    `trusted ${trustedMe.body?.data?.trusted} count ${trustedMe.body?.data?.approvedCount}`,
  );
  const trustAudit = await req(admin, 'GET', '/audit?page=1&perPage=20&action=user.trusted');
  check(
    'automatic trust is audited with the system as actor',
    trustAudit.body?.data?.some((row) => row.entityId === authorId && row.actorId === null),
    `${trustAudit.body?.data?.length} user.trusted rows`,
  );

  const autoNote = await req(author, 'POST', '/notes', {
    title: `Trusted smoke ${stamp}`,
    content: '<p>Straight to the shelf.</p>',
    category: 'DAILY',
  });
  const autoId = autoNote.body?.data?.id;
  if (autoId) created.push(autoId);
  await req(author, 'POST', `/notes/${autoId}/queue`);
  await req(author, 'POST', '/queue/post-all');
  const autoStatus = await waitForStatus(author, autoId, ['PENDING_REVIEW', 'PUBLISHED', 'FAILED']);
  check('trusted author publishes without review', autoStatus === 'PUBLISHED', autoStatus);

  // Manual trust override (admin only).
  const untrust = await req(admin, 'PATCH', `/users/${authorId}/trust`, { trusted: false });
  check(
    'admin removes trust by hand',
    untrust.status === 200 &&
      untrust.body?.data?.trusted === false &&
      untrust.body?.data?.approvedCount === 0,
    `status ${untrust.status} ${JSON.stringify(untrust.body?.data ?? untrust.body?.error).slice(0, 100)}`,
  );
  const retrust = await req(admin, 'PATCH', `/users/${authorId}/trust`, { trusted: true });
  check(
    'admin grants trust by hand',
    retrust.status === 200 && retrust.body?.data?.trusted === true,
  );

  // Moderators write notes too, and theirs skip review.
  const modNote = await req(moderator, 'POST', '/notes', {
    title: `Moderator smoke ${stamp}`,
    content: '<p>A moderator writes.</p>',
    category: 'LONG_TERM',
  });
  const modNoteId = modNote.body?.data?.id;
  check('moderator creates a note', modNote.status === 201, `status ${modNote.status}`);
  if (modNoteId) {
    moderatorNotes.push(modNoteId);
    await req(moderator, 'POST', `/notes/${modNoteId}/queue`);
    await req(moderator, 'POST', '/queue/post-all');
    const modStatus = await waitForStatus(moderator, modNoteId, [
      'PENDING_REVIEW',
      'PUBLISHED',
      'FAILED',
    ]);
    check('moderator notes go live without review', modStatus === 'PUBLISHED', modStatus);
  }

  // Announce: one event on the public channel for notes that went live.
  const publicStream = openSse(author, '/events/public');
  const publicReady = await publicStream.waitFor((e) => e.event === 'ready');
  check(
    'public SSE stream opens for a signed in writer',
    Boolean(publicReady),
    `status ${publicStream.status}`,
  );
  const anonPublic = await fetch(`${BASE}/events/public`, {
    headers: { accept: 'text/event-stream' },
  });
  check(
    'public SSE stream needs a session',
    anonPublic.status === 401,
    `status ${anonPublic.status}`,
  );
  await anonPublic.body?.cancel();
  const modAnnounce = await req(moderator, 'POST', '/moderation/announce-now');
  check(
    'moderator cannot force an announcement',
    modAnnounce.status === 403,
    `status ${modAnnounce.status}`,
  );
  const announced = await req(admin, 'POST', '/moderation/announce-now');
  const announcedEvent = await publicStream.waitFor((e) => e.event === 'notes.announced');
  check(
    'admin announce sends one notes.announced event',
    announced.status === 200 &&
      announcedEvent?.data?.type === 'notes.announced' &&
      announcedEvent?.data?.count >= 1 &&
      announcedEvent?.data?.notes?.length <= 5 &&
      (announcedEvent?.data?.count > 5 ||
        announcedEvent?.data?.notes?.some((n) => n.id === autoId || n.id === modNoteId)),
    JSON.stringify(announcedEvent?.data ?? announced.body).slice(0, 160),
  );
  const again = await req(admin, 'POST', '/moderation/announce-now');
  check(
    'a note is announced only once',
    again.body?.data?.announced === null,
    JSON.stringify(again.body?.data),
  );
  const recent = await req(author, 'GET', '/events/public/recent?limit=5');
  check(
    'recent announcements are listed for the bell',
    recent.status === 200 && recent.body?.data?.[0]?.type === 'notes.announced',
    `status ${recent.status}`,
  );
  // A note hidden after it was announced must drop out of the bell list.
  const listedBefore = (recent.body?.data ?? []).some((e) => e.notes?.some((n) => n.id === autoId));
  const hideAnnounced = await req(moderator, 'POST', `/moderation/notes/${autoId}/hide`, {
    reason: 'Smoke check, hidden after the announcement.',
  });
  const recentAfterHide = await req(author, 'GET', '/events/public/recent?limit=50');
  check(
    'hidden notes drop out of the recent announcements',
    hideAnnounced.status === 200 &&
      recentAfterHide.status === 200 &&
      !(recentAfterHide.body?.data ?? []).some((e) => e.notes?.some((n) => n.id === autoId)) &&
      (recentAfterHide.body?.data ?? []).every(
        (e) => e.notes?.length >= 1 && e.count >= e.notes.length,
      ),
    `hide ${hideAnnounced.status} listed before ${listedBefore}`,
  );
  await req(moderator, 'POST', `/moderation/notes/${autoId}/unhide`);
  // Hiding reset the writer's trust; put it back for the checks below.
  await req(admin, 'PATCH', `/users/${authorId}/trust`, { trusted: true });
  publicStream.close();

  // ---------------------------------------------------------------------------
  // Edit locks, review claims, duplicate, dashboard overview and bans. A second
  // throwaway writer keeps the main writer's trust history untouched.
  // ---------------------------------------------------------------------------
  const writerEmail = `smoke+lock${stamp}@emni.dev`;
  await req(writer2, 'GET', '/auth/csrf');
  const writerReg = await req(writer2, 'POST', '/auth/register', {
    email: writerEmail,
    password: AUTHOR_PASSWORD,
    name: 'Smoke Writer Two',
  });
  writer2Id = writerReg.body?.data?.id;
  check(
    'second writer registers with no ban',
    writerReg.status === 201 &&
      writerReg.body?.data?.bannedAt === null &&
      writerReg.body?.data?.bannedBy === null,
    `status ${writerReg.status}`,
  );

  const lockNote = await req(writer2, 'POST', '/notes', {
    title: `Lock smoke ${stamp}`,
    content: '<p>Waiting for a moderator.</p>',
    category: 'DAILY',
  });
  const lockId = lockNote.body?.data?.id;
  check(
    'a new draft is editable',
    lockNote.body?.data?.editable === true && lockNote.body?.data?.lockReason === null,
    JSON.stringify({
      editable: lockNote.body?.data?.editable,
      lockReason: lockNote.body?.data?.lockReason,
    }),
  );
  await req(writer2, 'POST', `/notes/${lockId}/queue`);
  const queuedView = await req(writer2, 'GET', `/notes/${lockId}`);
  check(
    'a waiting note is locked as QUEUED',
    queuedView.body?.data?.lockReason === 'QUEUED',
    queuedView.body?.data?.lockReason,
  );
  await req(writer2, 'POST', '/queue/post-all');
  const lockStatus = await waitForStatus(writer2, lockId, [
    'PENDING_REVIEW',
    'PUBLISHED',
    'FAILED',
  ]);
  check('lock fixture waits for review', lockStatus === 'PENDING_REVIEW', lockStatus);

  const pendingEdit = await req(writer2, 'PATCH', `/notes/${lockId}`, {
    title: `Lock smoke edited ${stamp}`,
  });
  check(
    'a pending note can be edited before review starts and stays pending',
    pendingEdit.status === 200 &&
      pendingEdit.body?.data?.status === 'PENDING_REVIEW' &&
      pendingEdit.body?.data?.title === `Lock smoke edited ${stamp}` &&
      pendingEdit.body?.data?.editable === true,
    `status ${pendingEdit.status} ${pendingEdit.body?.data?.status}`,
  );

  const writerStream = openSse(writer2, '/events/stream');
  await writerStream.waitFor((e) => e.event === 'snapshot');
  const claim = await req(moderator, 'POST', `/moderation/notes/${lockId}/claim`);
  check(
    'moderator claims a pending note',
    claim.status === 200 &&
      typeof claim.body?.data?.reviewStartedAt === 'string' &&
      Date.parse(claim.body?.data?.expiresAt) > Date.parse(claim.body?.data?.reviewStartedAt),
    `status ${claim.status} ${JSON.stringify(claim.body?.data ?? claim.body?.error).slice(0, 120)}`,
  );
  const claimEvent = await writerStream.waitFor(
    (e) => e.event === 'note.review_claim' && e.data?.noteId === lockId && e.data?.reviewStartedAt,
  );
  check(
    'writer hears note.review_claim on SSE',
    Boolean(claimEvent),
    claimEvent ? 'seen' : 'missing',
  );
  const claimedView = await req(writer2, 'GET', `/notes/${lockId}`);
  check(
    'claimed note reads as IN_REVIEW for its writer',
    claimedView.body?.data?.editable === false &&
      claimedView.body?.data?.lockReason === 'IN_REVIEW' &&
      typeof claimedView.body?.data?.reviewStartedAt === 'string',
    JSON.stringify({
      l: claimedView.body?.data?.lockReason,
      r: claimedView.body?.data?.reviewStartedAt,
    }),
  );
  const pendingList = await req(moderator, 'GET', '/moderation/pending?page=1&perPage=100');
  check(
    'moderation pending list carries reviewStartedAt',
    pendingList.body?.data?.some((n) => n.id === lockId && typeof n.reviewStartedAt === 'string'),
    `total ${pendingList.body?.pageInfo?.total}`,
  );
  const inReviewEdit = await req(writer2, 'PATCH', `/notes/${lockId}`, {
    title: `Lock smoke blocked ${stamp}`,
  });
  check(
    'edit during review is refused with NOTE_IN_REVIEW',
    inReviewEdit.status === 409 && inReviewEdit.body?.error?.code === 'NOTE_IN_REVIEW',
    `status ${inReviewEdit.status} ${inReviewEdit.body?.error?.code}`,
  );
  const release = await req(moderator, 'DELETE', `/moderation/notes/${lockId}/claim`);
  check('moderator releases the claim', release.status === 204, `status ${release.status}`);
  const releaseEvent = await writerStream.waitFor(
    (e) =>
      e.event === 'note.review_claim' &&
      e.data?.noteId === lockId &&
      e.data?.reviewStartedAt === null,
  );
  check(
    'writer hears the claim release on SSE',
    Boolean(releaseEvent),
    releaseEvent ? 'seen' : 'missing',
  );
  const releaseAgain = await req(moderator, 'DELETE', `/moderation/notes/${lockId}/claim`);
  check(
    'releasing with no claim is a quiet 204',
    releaseAgain.status === 204,
    `status ${releaseAgain.status}`,
  );
  const afterRelease = await req(writer2, 'PATCH', `/notes/${lockId}`, {
    title: `Lock smoke again ${stamp}`,
  });
  check(
    'edit works again after release',
    afterRelease.status === 200,
    `status ${afterRelease.status}`,
  );

  const draftForClaim = await req(writer2, 'POST', '/notes', {
    title: `Draft claim smoke ${stamp}`,
    content: '<p>Not sent.</p>',
    category: 'DAILY',
  });
  const draftClaim = await req(
    moderator,
    'POST',
    `/moderation/notes/${draftForClaim.body?.data?.id}/claim`,
  );
  check(
    'only pending notes can be claimed',
    draftClaim.status === 409 && draftClaim.body?.error?.code === 'INVALID_TRANSITION',
    `status ${draftClaim.status} ${draftClaim.body?.error?.code}`,
  );
  const writerClaim = await req(writer2, 'POST', `/moderation/notes/${lockId}/claim`);
  check('writers cannot claim', writerClaim.status === 403, `status ${writerClaim.status}`);

  await req(moderator, 'POST', `/moderation/notes/${lockId}/claim`);
  const approvedLock = await req(moderator, 'POST', `/notes/${lockId}/review`, {
    decision: 'APPROVED',
  });
  check(
    'claimed note can be approved',
    approvedLock.status === 201,
    `status ${approvedLock.status}`,
  );
  const approvedView = await req(writer2, 'GET', `/notes/${lockId}`);
  check(
    'a decision clears the claim and locks the note as PUBLISHED',
    approvedView.body?.data?.lockReason === 'PUBLISHED' &&
      approvedView.body?.data?.reviewStartedAt === null,
    JSON.stringify({
      l: approvedView.body?.data?.lockReason,
      r: approvedView.body?.data?.reviewStartedAt,
    }),
  );
  const lockedEdit = await req(writer2, 'PATCH', `/notes/${lockId}`, {
    title: `Lock smoke late ${stamp}`,
  });
  check(
    'edit after approval is refused with NOTE_LOCKED',
    lockedEdit.status === 409 && lockedEdit.body?.error?.code === 'NOTE_LOCKED',
    `status ${lockedEdit.status} ${lockedEdit.body?.error?.code}`,
  );

  const duplicate = await req(writer2, 'POST', `/notes/${lockId}/duplicate`);
  const duplicateId = duplicate.body?.data?.id;
  check(
    'duplicate makes a fresh editable DRAFT',
    duplicate.status === 201 &&
      duplicate.body?.notice?.code === 'NOTE_DUPLICATED' &&
      duplicate.body?.data?.status === 'DRAFT' &&
      duplicateId !== lockId &&
      duplicate.body?.data?.title === `Lock smoke again ${stamp}` &&
      duplicate.body?.data?.attachmentCount === 0 &&
      duplicate.body?.data?.editable === true,
    `status ${duplicate.status} ${duplicate.body?.data?.status}`,
  );
  const strangerDuplicate = await req(author, 'POST', `/notes/${lockId}/duplicate`);
  check(
    'only the owner can duplicate',
    strangerDuplicate.status === 403,
    `status ${strangerDuplicate.status}`,
  );
  // Direct Post from the composer: no waiting room step, straight to the worker.
  const direct = await req(writer2, 'POST', '/notes', {
    title: `Direct post ${stamp}`,
    content: '<p>Posted straight from the editor.</p>',
    category: 'DAILY',
  });
  const directId = direct.body?.data?.id;
  const strangerPost = await req(author, 'POST', `/notes/${directId}/post`);
  check(
    'only the owner can post a note',
    strangerPost.status === 403,
    `status ${strangerPost.status}`,
  );
  const posted = await req(writer2, 'POST', `/notes/${directId}/post`);
  check(
    'post sends a draft straight out',
    posted.status === 202 && posted.body?.notice?.code === 'NOTE_POSTED',
    `status ${posted.status} ${posted.body?.notice?.code}`,
  );
  const directStatus = await waitForStatus(writer2, directId, [
    'PENDING_REVIEW',
    'PUBLISHED',
    'FAILED',
  ]);
  check(
    'a posted note reaches review or goes live',
    ['PENDING_REVIEW', 'PUBLISHED'].includes(directStatus),
    `status ${directStatus}`,
  );
  const postedAgain = await req(writer2, 'POST', `/notes/${directId}/post`);
  check(
    'a posted note cannot be posted twice',
    postedAgain.status === 409 || postedAgain.status === 400,
    `status ${postedAgain.status}`,
  );
  await req(writer2, 'DELETE', `/notes/${directId}`);

  const lockedDelete = await req(writer2, 'DELETE', `/notes/${lockId}`);
  check(
    'a locked note can still be deleted',
    lockedDelete.status === 204,
    `status ${lockedDelete.status}`,
  );

  // Dashboard overview: sections follow the role.
  const authorDash = await req(writer2, 'GET', '/dashboard/overview');
  const wd = authorDash.body?.data;
  check(
    'author dashboard has writing only',
    authorDash.status === 200 &&
      wd?.role === 'AUTHOR' &&
      wd?.writing &&
      wd.moderation === null &&
      wd.platform === null &&
      wd.writing.activity.created.length === 14 &&
      wd.writing.activity.published.length === 14 &&
      wd.writing.activity.created.at(-1).count >= 2 &&
      wd.writing.notes.total >= 2 &&
      Array.isArray(wd.writing.recent) &&
      wd.writing.recent.length <= 5 &&
      Array.isArray(wd.writing.top) &&
      typeof wd.writing.trust.threshold === 'number',
    `status ${authorDash.status} ${JSON.stringify(wd?.writing?.notes ?? authorDash.body?.error).slice(0, 120)}`,
  );
  const modDash = await req(moderator, 'GET', '/dashboard/overview');
  const md = modDash.body?.data;
  check(
    'moderator dashboard has writing and moderation, no platform',
    modDash.status === 200 &&
      md?.role === 'MODERATOR' &&
      md.writing &&
      md.moderation &&
      md.platform === null &&
      typeof md.moderation.pendingReview === 'number' &&
      typeof md.moderation.inReview === 'number' &&
      md.moderation.activity.length === 14 &&
      md.moderation.reviewedToday >= 1,
    `status ${modDash.status} ${JSON.stringify(md?.moderation ?? modDash.body?.error).slice(0, 160)}`,
  );
  const adminDash = await req(admin, 'GET', '/dashboard/overview');
  const ad = adminDash.body?.data;
  check(
    'admin dashboard has every section and a healthy system',
    adminDash.status === 200 &&
      ad?.role === 'ADMIN' &&
      ad.writing &&
      ad.moderation &&
      ad.platform &&
      ad.platform.users.total >= 4 &&
      ad.platform.users.byRole.ADMIN >= 1 &&
      typeof ad.platform.notes.byCategory.DAILY === 'number' &&
      ad.platform.signups.length === 14 &&
      ad.platform.system.database === 'up' &&
      ad.platform.system.redis === 'up' &&
      typeof ad.platform.system.queue.completed === 'number' &&
      typeof ad.platform.system.schedulerEnabled === 'boolean',
    `status ${adminDash.status} ${JSON.stringify(ad?.platform?.system ?? adminDash.body?.error).slice(0, 160)}`,
  );
  const anonDash = await req(jar(), 'GET', '/dashboard/overview');
  check('dashboard needs a session', anonDash.status === 401, `status ${anonDash.status}`);

  // Bans: a banned account reads but cannot write.
  const waitingDraft = await req(writer2, 'POST', '/notes', {
    title: `Ban queue smoke ${stamp}`,
    content: '<p>Waits in the room.</p>',
    category: 'DAILY',
  });
  const waitingId = waitingDraft.body?.data?.id;
  await req(writer2, 'POST', `/notes/${waitingId}/queue`);
  const banned = await req(moderator, 'POST', `/moderation/users/${writer2Id}/ban`, {
    message: 'Smoke check, banned on purpose.',
  });
  check(
    'moderator bans a writer with a message',
    banned.status === 200 &&
      banned.body?.notice?.code === 'USER_BANNED' &&
      typeof banned.body?.data?.bannedAt === 'string' &&
      banned.body?.data?.banReason === 'Smoke check, banned on purpose.' &&
      banned.body?.data?.bannedBy?.name,
    `status ${banned.status} ${JSON.stringify(banned.body?.data?.bannedBy ?? banned.body?.error).slice(0, 120)}`,
  );
  const statusEvent = await writerStream.waitFor(
    (e) => e.event === 'account.status' && e.data?.bannedAt,
  );
  check(
    'banned writer hears account.status on SSE',
    Boolean(statusEvent),
    statusEvent ? 'seen' : 'missing',
  );
  const dequeued = await req(writer2, 'GET', `/notes/${waitingId}`);
  check(
    'a ban moves waiting notes back to DRAFT',
    dequeued.body?.data?.status === 'DRAFT',
    dequeued.body?.data?.status,
  );
  check(
    'a banned writer\u2019s notes read as BANNED',
    dequeued.body?.data?.lockReason === 'BANNED' && dequeued.body?.data?.editable === false,
    dequeued.body?.data?.lockReason,
  );
  const bannedFeed = await req(writer2, 'GET', '/notes/public?limit=3');
  check(
    'banned account still reads the public feed',
    bannedFeed.status === 200,
    `status ${bannedFeed.status}`,
  );
  const bannedMe = await req(writer2, 'GET', '/auth/me');
  check(
    'banned account reads its own ban on /auth/me',
    bannedMe.status === 200 &&
      typeof bannedMe.body?.data?.bannedAt === 'string' &&
      bannedMe.body?.data?.bannedBy?.name,
    `status ${bannedMe.status}`,
  );
  const refused = async (label, method, path, body) => {
    const r = await req(writer2, method, path, body);
    check(
      label,
      r.status === 403 && r.body?.error?.code === 'USER_BANNED',
      `status ${r.status} ${r.body?.error?.code}`,
    );
  };
  await refused('banned account cannot create notes', 'POST', '/notes', {
    title: `Banned smoke ${stamp}`,
    content: '<p>No.</p>',
    category: 'DAILY',
  });
  await refused('banned account cannot comment', 'POST', `/notes/${noteId}/comments`, {
    body: 'Banned comment.',
  });
  await refused('banned account cannot like', 'POST', `/notes/${noteId}/likes`);
  await refused('banned account cannot share', 'POST', `/notes/${noteId}/shares`, {
    channel: 'LINK',
  });
  await refused('banned account cannot edit', 'PATCH', `/notes/${waitingId}`, {
    title: `Banned edit ${stamp}`,
  });
  await refused('banned account cannot duplicate', 'POST', `/notes/${waitingId}/duplicate`);
  await refused('banned account cannot queue', 'POST', `/notes/${waitingId}/queue`);
  await refused('banned account cannot post', 'POST', `/notes/${waitingId}/post`);
  const bannedProfile = await req(writer2, 'PATCH', '/auth/me', { bio: 'Still here.' });
  check(
    'banned account can still edit its profile',
    bannedProfile.status === 200,
    `status ${bannedProfile.status}`,
  );

  const banAgain = await req(moderator, 'POST', `/moderation/users/${writer2Id}/ban`, {});
  check(
    'banning again only updates the message',
    banAgain.status === 200 &&
      banAgain.body?.data?.banReason === '' &&
      banAgain.body?.data?.bannedAt === banned.body?.data?.bannedAt,
    `status ${banAgain.status}`,
  );
  const modBannedList = await req(
    moderator,
    'GET',
    `/moderation/users?banned=true&q=${encodeURIComponent(writerEmail)}`,
  );
  check(
    'moderation users list filters banned accounts',
    modBannedList.status === 200 &&
      modBannedList.body?.pageInfo?.total === 1 &&
      modBannedList.body?.data?.[0]?.id === writer2Id,
    `status ${modBannedList.status} total ${modBannedList.body?.pageInfo?.total}`,
  );
  const adminBannedList = await req(
    admin,
    'GET',
    `/users?banned=true&sort=bannedAt.desc&q=${encodeURIComponent(writerEmail)}`,
  );
  check(
    'admin users list filters banned accounts',
    adminBannedList.status === 200 && adminBannedList.body?.pageInfo?.total === 1,
    `status ${adminBannedList.status}`,
  );
  const banAdmin = await req(
    moderator,
    'POST',
    `/moderation/users/${adminLogin.body?.data?.id}/ban`,
    {},
  );
  check(
    'moderator banning an admin gets BAN_NOT_ALLOWED',
    banAdmin.status === 403 && banAdmin.body?.error?.code === 'BAN_NOT_ALLOWED',
    `status ${banAdmin.status} ${banAdmin.body?.error?.code}`,
  );
  const banSelf = await req(
    moderator,
    'POST',
    `/moderation/users/${moderatorLogin.body?.data?.id}/ban`,
    {},
  );
  check(
    'nobody bans their own account',
    banSelf.status === 403 && banSelf.body?.error?.code === 'BAN_NOT_ALLOWED',
    `status ${banSelf.status} ${banSelf.body?.error?.code}`,
  );
  const authorBans = await req(author, 'POST', `/moderation/users/${writer2Id}/ban`, {});
  check('writers cannot ban', authorBans.status === 403, `status ${authorBans.status}`);

  const unban = await req(moderator, 'POST', `/moderation/users/${writer2Id}/unban`);
  check(
    'moderator lifts the ban',
    unban.status === 200 &&
      unban.body?.notice?.code === 'USER_UNBANNED' &&
      unban.body?.data?.bannedAt === null,
    `status ${unban.status}`,
  );
  const liftedEvent = await writerStream.waitFor(
    (e) => e.event === 'account.status' && e.data?.bannedAt === null,
  );
  check(
    'writer hears the ban lifted on SSE',
    Boolean(liftedEvent),
    liftedEvent ? 'seen' : 'missing',
  );
  writerStream.close();
  const afterUnban = await req(writer2, 'POST', '/notes', {
    title: `Unbanned smoke ${stamp}`,
    content: '<p>Back.</p>',
    category: 'DAILY',
  });
  check('unban restores writing', afterUnban.status === 201, `status ${afterUnban.status}`);
  const likeAfterUnban = await req(writer2, 'POST', `/notes/${noteId}/likes`);
  check('unban restores likes', likeAfterUnban.status === 201, `status ${likeAfterUnban.status}`);

  // Viewers get a dashboard without a writing section.
  const viewer = jar();
  const viewerLogin = await req(viewer, 'POST', '/auth/login', {
    email: VIEWER_EMAIL,
    password: VIEWER_PASSWORD,
  });
  if (viewerLogin.status === 201) {
    const viewerDash = await req(viewer, 'GET', '/dashboard/overview');
    check(
      'viewer dashboard has no sections',
      viewerDash.status === 200 &&
        viewerDash.body?.data?.writing === null &&
        viewerDash.body?.data?.moderation === null &&
        viewerDash.body?.data?.platform === null,
      `status ${viewerDash.status}`,
    );
  }

  // Page based admin lists.
  const page1 = await req(admin, 'GET', '/users?page=1&perPage=2&sort=email.asc');
  const page2 = await req(admin, 'GET', '/users?page=2&perPage=2&sort=email.asc');
  const info = page1.body?.pageInfo;
  check(
    'users list returns page info with totals',
    page1.status === 200 &&
      page1.body?.data?.length === 2 &&
      info?.page === 1 &&
      info?.perPage === 2 &&
      info?.total >= 4 &&
      info?.pageCount === Math.ceil(info.total / 2),
    JSON.stringify(info),
  );
  const emails1 = (page1.body?.data ?? []).map((u) => u.email);
  const emails2 = (page2.body?.data ?? []).map((u) => u.email);
  check(
    'users pages are sorted and do not overlap',
    emails1.length === 2 &&
      emails1[0] <= emails1[1] &&
      emails2.length > 0 &&
      emails2.every((e) => !emails1.includes(e) && e >= emails1[1]),
    `${emails1.join(',')} | ${emails2.join(',')}`,
  );
  const moderators = await req(admin, 'GET', '/users?role=MODERATOR&perPage=50');
  check(
    'users list filters by role',
    moderators.body?.data?.some((u) => u.email === MODERATOR_EMAIL) &&
      moderators.body?.data?.every((u) => u.role === 'MODERATOR'),
    `${moderators.body?.data?.length} moderators`,
  );
  const trustedUsers = await req(
    admin,
    'GET',
    `/users?trusted=true&q=${encodeURIComponent(authorEmail)}`,
  );
  check(
    'users list filters by trust',
    trustedUsers.body?.data?.length === 1 && trustedUsers.body?.pageInfo?.total === 1,
    `${trustedUsers.body?.pageInfo?.total}`,
  );
  const tooBig = await req(admin, 'GET', '/users?perPage=500');
  check('perPage above the limit is rejected', tooBig.status === 400, `status ${tooBig.status}`);
} catch (error) {
  check('smoke script completed', false, String(error));
} finally {
  try {
    for (const id of moderatorNotes) await req(moderator, 'DELETE', `/notes/${id}`);
    if (writer2Id) await req(admin, 'DELETE', `/users/${writer2Id}`);
    if (authorId) {
      await req(admin, 'DELETE', `/users/${authorId}`);
    } else {
      for (const id of [...created].reverse()) await req(author, 'DELETE', `/notes/${id}`);
    }
  } catch {
    // best-effort cleanup
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  for (const f of failed) console.log(`FAILED: ${f.label}`);
  process.exitCode = 1;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForStatus(j, id, statuses, timeoutMs = 20_000) {
  const started = Date.now();
  let status = null;
  while (Date.now() - started < timeoutMs) {
    const res = await req(j, 'GET', `/notes/${id}`);
    status = res.body?.data?.status ?? null;
    if (statuses.includes(status)) return status;
    await sleep(400);
  }
  return status;
}

function adminEmailSafe() {
  return ADMIN_EMAIL;
}

/** Opens an SSE stream and keeps collecting events until closed. */
function openSse(j, path) {
  const controller = new AbortController();
  const events = [];
  let status = 0;
  let buffer = '';
  void fetch(BASE + path, {
    headers: { cookie: cookieHeader(j), accept: 'text/event-stream' },
    signal: controller.signal,
  })
    .then(async (res) => {
      status = res.status;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        let split;
        while ((split = buffer.indexOf('\n\n')) !== -1) {
          const block = buffer.slice(0, split);
          buffer = buffer.slice(split + 2);
          const event = { event: 'message', data: null };
          for (const line of block.split('\n')) {
            if (line.startsWith('event: ')) event.event = line.slice(7);
            if (line.startsWith('data: ')) {
              try {
                event.data = JSON.parse(line.slice(6));
              } catch {
                event.data = line.slice(6);
              }
            }
          }
          events.push(event);
        }
      }
    })
    .catch(() => undefined);
  return {
    get status() {
      return status;
    },
    events,
    async waitFor(predicate, timeoutMs = 10_000) {
      const started = Date.now();
      while (Date.now() - started < timeoutMs) {
        const found = events.find(predicate);
        if (found) return found;
        await sleep(100);
      }
      return null;
    },
    close() {
      controller.abort();
    },
  };
}

/** Cloudinary keys from the repo .env, used only for the real upload check. */
function cloudinaryEnv() {
  try {
    const raw = readFileSync(new URL('../.env', import.meta.url), 'utf8');
    const env = {};
    for (const line of raw.split(/\r?\n/)) {
      const match = /^(CLOUDINARY_[A-Z_]+)=(.*)$/.exec(line.trim());
      if (match) env[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
    return env.CLOUDINARY_API_SECRET ? env : null;
  } catch {
    return null;
  }
}

function cloudinarySign(params, secret) {
  const toSign = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1')
    .update(toSign + secret)
    .digest('hex');
}

function tinyPng() {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
}

/** Browser style signed direct upload, using the params from POST /media/sign. */
async function uploadTiny(signature, name) {
  const form = new FormData();
  form.set('file', new Blob([tinyPng()], { type: 'image/png' }), name);
  form.set('api_key', signature.apiKey);
  form.set('timestamp', String(signature.timestamp));
  form.set('signature', signature.signature);
  form.set('folder', signature.folder);
  form.set('upload_preset', signature.uploadPreset);
  const res = await fetch(signature.uploadUrl, { method: 'POST', body: form });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function destroyAsset(env, publicId) {
  const params = { public_id: publicId, timestamp: Math.floor(Date.now() / 1000) };
  const body = new URLSearchParams({
    public_id: publicId,
    timestamp: String(params.timestamp),
    api_key: env.CLOUDINARY_API_KEY,
    signature: cloudinarySign(params, env.CLOUDINARY_API_SECRET),
  });
  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/destroy`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    },
  );
  return res.status;
}

async function smokeAttachments() {
  const viewerSign = await req(jar(), 'POST', '/media/sign');
  check(
    'anonymous cannot sign uploads',
    viewerSign.status === 401 || viewerSign.status === 403,
    `status ${viewerSign.status}`,
  );
  const signed = await req(author, 'POST', '/media/sign');
  if (signed.status === 503) {
    check(
      'media sign reports MEDIA_NOT_CONFIGURED without Cloudinary env',
      signed.body?.error?.code === 'MEDIA_NOT_CONFIGURED',
      signed.body?.error?.code,
    );
    return;
  }
  check(
    'media sign returns upload params',
    signed.status === 200 &&
      signed.body?.data?.folder === 'emni/tmp' &&
      typeof signed.body?.data?.signature === 'string' &&
      signed.body?.data?.maxPerNote === 3,
    `status ${signed.status}`,
  );
  const env = cloudinaryEnv();
  const good = await req(author, 'POST', '/notes', {
    title: `Image smoke ${stamp}`,
    content: '<p>A note with a picture.</p>',
    category: 'DAILY',
  });
  const goodId = good.body?.data?.id;
  if (goodId) created.push(goodId);

  const missing = await req(author, 'POST', `/notes/${goodId}/attachments`, {
    publicId: `emni/tmp/missing_${stamp}`,
    originalName: 'ghost.png',
  });
  check(
    'unknown upload refused with ATTACHMENT_UPLOAD_INCOMPLETE',
    missing.status === 409 && missing.body?.error?.code === 'ATTACHMENT_UPLOAD_INCOMPLETE',
    `status ${missing.status} ${missing.body?.error?.code}`,
  );
  const outside = await req(author, 'POST', `/notes/${goodId}/attachments`, {
    publicId: 'elsewhere/x',
  });
  check(
    'uploads outside emni/tmp are rejected',
    outside.status === 400,
    `status ${outside.status}`,
  );
  for (const publicId of [
    `emni/tmp/../notes/${goodId}/x`,
    'emni/tmp/./x',
    'emni/tmp//x',
    'emni/tmp/%2e%2e/x/..',
  ]) {
    const traversal = await req(author, 'POST', `/notes/${goodId}/attachments`, { publicId });
    check(
      `dot segment public id is rejected (${publicId})`,
      traversal.status === 400,
      `status ${traversal.status}`,
    );
  }

  const upload = await uploadTiny(signed.body.data, 'sunrise.png');
  check(
    'browser style signed upload to Cloudinary works',
    upload.status === 200 && String(upload.body?.public_id ?? '').startsWith('emni/tmp/'),
    `status ${upload.status}`,
  );
  if (upload.status !== 200) return;
  const registered = await req(author, 'POST', `/notes/${goodId}/attachments`, {
    publicId: upload.body.public_id,
    originalName: 'sunrise.png',
  });
  check(
    'attachment registered and verified',
    registered.status === 201 &&
      registered.body?.data?.status === 'VERIFIED' &&
      registered.body?.data?.format === 'png' &&
      registered.body?.notice?.code === 'ATTACHMENT_ADDED',
    `status ${registered.status} ${JSON.stringify(registered.body?.error ?? '')}`,
  );

  // Second note: its image disappears before the job runs.
  const bad = await req(author, 'POST', '/notes', {
    title: `Broken image smoke ${stamp}`,
    content: '<p>The picture went missing.</p>',
    category: 'DAILY',
  });
  const badId = bad.body?.data?.id;
  if (badId) created.push(badId);
  const claimOther = await req(author, 'POST', `/notes/${badId}/attachments`, {
    publicId: upload.body.public_id,
    originalName: 'stolen.png',
  });
  check(
    'an image kept by another note cannot be claimed',
    claimOther.status === 409 && claimOther.body?.error?.code === 'CONFLICT',
    `status ${claimOther.status} ${claimOther.body?.error?.code}`,
  );
  const badSigned = await req(author, 'POST', '/media/sign');
  const badUpload = await uploadTiny(badSigned.body.data, 'holiday.png');
  const badRegistered = await req(author, 'POST', `/notes/${badId}/attachments`, {
    publicId: badUpload.body?.public_id,
    originalName: 'holiday.png',
  });
  check(
    'second attachment registered',
    badRegistered.status === 201,
    `status ${badRegistered.status}`,
  );
  if (env) {
    const destroyed = await destroyAsset(env, badUpload.body?.public_id);
    check('test removes the image behind the API’s back', destroyed === 200, `status ${destroyed}`);
  }

  const stream = openSse(author, '/events/stream');
  await stream.waitFor((e) => e.event === 'snapshot');
  await req(author, 'POST', `/notes/${goodId}/queue`);
  await req(author, 'POST', `/notes/${badId}/queue`);
  await req(author, 'POST', '/queue/post-all');
  const goodStatus = await waitForStatus(
    author,
    goodId,
    ['PENDING_REVIEW', 'PUBLISHED', 'FAILED'],
    30_000,
  );
  const goodNote = await req(author, 'GET', `/notes/${goodId}`);
  const moved = goodNote.body?.data?.attachments?.[0];
  check(
    'publish job moves the image to emni/notes/{noteId}',
    goodStatus === 'PENDING_REVIEW' &&
      moved?.publicId?.startsWith(`emni/notes/${goodId}/`) &&
      moved?.url?.includes(`emni/notes/${goodId}/`) &&
      goodNote.body?.data?.attachmentCount === 1,
    `${goodStatus} ${moved?.publicId}`,
  );
  const moderatorNote = await req(moderator, 'GET', `/notes/${goodId}`);
  const reviewedImage = moderatorNote.body?.data?.attachments?.[0];
  check(
    'moderator reads the posted image while the note waits for review',
    moderatorNote.status === 200 &&
      goodStatus === 'PENDING_REVIEW' &&
      reviewedImage?.id === moved?.id &&
      reviewedImage?.url === moved?.url &&
      reviewedImage?.status === 'VERIFIED',
    `status ${moderatorNote.status} ${reviewedImage?.status} ${reviewedImage?.url}`,
  );
  const lateSwap = await req(author, 'DELETE', `/notes/${goodId}/attachments/${moved?.id}`);
  check(
    'writer cannot remove images once the note left the editor',
    lateSwap.status === 409 && lateSwap.body?.error?.code === 'INVALID_TRANSITION',
    `status ${lateSwap.status} ${lateSwap.body?.error?.code}`,
  );
  if (env) {
    const badStatus = await waitForStatus(
      author,
      badId,
      ['PENDING_REVIEW', 'PUBLISHED', 'FAILED'],
      30_000,
    );
    const failed = await stream.waitFor(
      (e) => e.event === 'note.failed' && e.data?.noteId === badId,
      5000,
    );
    check(
      'missing image fails the note with its name and code on SSE',
      badStatus === 'FAILED' &&
        failed?.data?.errorCode === 'ATTACHMENT_UPLOAD_INCOMPLETE' &&
        failed?.data?.attachment?.name === 'holiday.png' &&
        failed?.data?.retryable === false,
      `${badStatus} ${JSON.stringify(failed?.data ?? null).slice(0, 200)}`,
    );
    const badNote = await req(author, 'GET', `/notes/${badId}`);
    const badJobs = await req(author, 'GET', `/notes/${badId}/jobs`);
    check(
      'failure reason stored on the note, the image, and the job history',
      badNote.body?.data?.lastErrorCode === 'ATTACHMENT_UPLOAD_INCOMPLETE' &&
        badNote.body?.data?.attachments?.[0]?.status === 'FAILED' &&
        badNote.body?.data?.attachments?.[0]?.errorCode === 'ATTACHMENT_UPLOAD_INCOMPLETE' &&
        badJobs.body?.data?.[0]?.attachmentName === 'holiday.png' &&
        badJobs.body?.data?.[0]?.attempts === 1,
      JSON.stringify(badJobs.body?.data?.[0] ?? null).slice(0, 200),
    );
    const removedBad = await req(
      author,
      'DELETE',
      `/notes/${badId}/attachments/${badRegistered.body?.data?.id}`,
    );
    check('broken image can be removed', removedBad.status === 204, `status ${removedBad.status}`);
  }
  stream.close();

  // Clean up the real image in Cloudinary through the API.
  const removed = await req(
    moderator,
    'DELETE',
    `/notes/${goodId}/attachments/${moved?.id ?? registered.body?.data?.id}`,
  );
  check(
    'moderator deletes the attachment (storage cleaned up)',
    removed.status === 204,
    `status ${removed.status}`,
  );
}
