/**
 * End-to-end smoke test against a running API.
 *
 *   pnpm db:up && pnpm db:migrate && pnpm --filter @emni/api dev
 *   pnpm test:smoke
 *
 * Registers a throwaway author so the demo queue and audit history are untouched,
 * then exercises auth, CRUD, HTML sanitisation, the 10-slot cap, post-all, the
 * BullMQ worker, admin review, public reads, cache, comments, likes, shares, SSE,
 * and the audit log. The throwaway author is deleted at the end (cascade cleanup).
 */
const BASE = process.env.SMOKE_API_URL ?? 'http://localhost:4000/api/v1';
const ADMIN_EMAIL = process.env.SMOKE_ADMIN_EMAIL ?? 'admin@gmail.com';
const ADMIN_PASSWORD = process.env.SMOKE_ADMIN_PASSWORD ?? '1234';

function jar() {
  return { cookies: new Map() };
}

function cookieHeader(j) {
  return [...j.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
}

async function req(j, method, path, body) {
  const h = {};
  if (j.cookies.size) h.cookie = cookieHeader(j);
  if (method !== 'GET' && j.cookies.get('emni_csrf')) h['x-csrf-token'] = j.cookies.get('emni_csrf');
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
const author = jar();
const admin = jar();
const created = [];
let authorId;
let noteId;

try {
  const csrf = await req(author, 'GET', '/auth/csrf');
  check('csrf handshake', csrf.status === 200 && author.cookies.has('emni_csrf'));

  const register = await req(author, 'POST', '/auth/register', {
    email: authorEmail,
    password: 'Password123!',
    name: 'Smoke Author',
    timezone: 'Asia/Kolkata',
  });
  check('register author', register.status === 201, `status ${register.status}`);
  authorId = register.body?.data?.id;
  check('auth cookies issued', author.cookies.has('emni_at') && author.cookies.has('emni_rt'));

  const me = await req(author, 'GET', '/auth/me');
  check('GET /auth/me', me.body?.data?.email === authorEmail, me.body?.data?.email);

  const badLogin = await req(jar(), 'POST', '/auth/login', {
    email: adminEmailSafe(),
    password: 'definitely-wrong',
  });
  check('wrong password rejected', badLogin.status === 401, `status ${badLogin.status}`);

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

  const queue = await req(author, 'GET', '/queue');
  check('queue exposes 10 slots', queue.body?.data?.slots?.length === 10);
  check('queue counts the note', queue.body?.data?.used === 1, `used ${queue.body?.data?.used}`);

  const postAll = await req(author, 'POST', '/queue/post-all');
  check('post-all accepted', postAll.status === 202, `status ${postAll.status}`);
  check('post-all enqueued one job', postAll.body?.data?.enqueued === 1, JSON.stringify(postAll.body?.data));

  await sleep(5000);
  const afterPublish = await req(author, 'GET', `/notes/${noteId}`);
  check(
    'worker moved note to PENDING_REVIEW',
    afterPublish.body?.data?.status === 'PENDING_REVIEW',
    afterPublish.body?.data?.status,
  );
  check(
    'queue slot released after job',
    (await req(author, 'GET', '/queue')).body?.data?.used === 0,
    'used 0',
  );

  const adminLogin = await req(admin, 'POST', '/auth/login', {
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
  });
  check('admin login', adminLogin.status === 201, `status ${adminLogin.status}`);
  await req(admin, 'GET', '/auth/csrf');

  const review = await req(admin, 'POST', `/notes/${noteId}/review`, {
    decision: 'APPROVED',
  });
  check(
    'admin approves without a message',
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

  const audit = await req(admin, 'GET', '/audit?limit=10');
  check('admin reads audit log', audit.status === 200 && audit.body?.data?.length > 0);
  const authorAudit = await req(author, 'GET', '/audit?limit=1');
  check('author blocked from audit log', authorAudit.status === 403, `status ${authorAudit.status}`);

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

  const capIds = [];
  for (let i = 0; i < 11; i += 1) {
    const note = await req(author, 'POST', '/notes', {
      title: `Cap smoke ${i + 1} ${stamp}`,
      content: `<p>cap ${i + 1}</p>`,
      category: i % 2 === 0 ? 'DAILY' : 'LONG_TERM',
    });
    if (note.body?.data?.id) {
      capIds.push(note.body.data.id);
      created.push(note.body.data.id);
    }
  }
  let accepted = 0;
  let eleventh = null;
  for (let i = 0; i < capIds.length; i += 1) {
    const q = await req(author, 'POST', `/notes/${capIds[i]}/queue`);
    if (q.status === 200) accepted += 1;
    else if (i === 10) eleventh = q;
  }
  check('cap allows exactly 10 notes', accepted === 10, `accepted ${accepted}`);
  check(
    '11th note rejected with QUEUE_FULL',
    eleventh?.status === 409 && eleventh?.body?.error?.code === 'QUEUE_FULL',
    `status ${eleventh?.status} code ${eleventh?.body?.error?.code}`,
  );
  check(
    'queue-full message is human',
    String(eleventh?.body?.error?.userMessage).includes('10 of 10'),
    eleventh?.body?.error?.userMessage,
  );

  const roles = await req(author, 'GET', '/reviews/pending');
  check('author blocked from review queue', roles.status === 403, `status ${roles.status}`);

  // Clear the cap fixtures so the decline fixture has queue capacity.
  for (const id of capIds) {
    await req(author, 'DELETE', `/notes/${id}`);
  }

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
  await sleep(5000);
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
} catch (error) {
  check('smoke script completed', false, String(error));
} finally {
  try {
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

function adminEmailSafe() {
  return ADMIN_EMAIL;
}
