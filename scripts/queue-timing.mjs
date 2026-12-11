/**
 * Measures the publish pipeline for one note.
 *
 *   pnpm test:queue
 *
 * Requires the API to be running (default http://localhost:4000/api/v1; override
 * with SMOKE_API_URL). Web is on http://localhost:3100 but is not needed here.
 * Registers a throwaway author, queues one note,
 * records the time from "post all" to the terminal PENDING_REVIEW state, then
 * deletes the author (cascade cleanup). Prints enqueue time, worker time, and
 * the server's own `queue.job.completed durationMs` hint.
 */
const BASE = process.env.SMOKE_API_URL ?? 'http://localhost:4000/api/v1';
const ADMIN_EMAIL = process.env.SMOKE_ADMIN_EMAIL ?? 'admin@gmail.com';
const ADMIN_PASSWORD = process.env.SMOKE_ADMIN_PASSWORD ?? '1234';

const jar = new Map();
async function req(method, path, body) {
  const headers = {};
  if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  if (method !== 'GET' && jar.get('emni_csrf')) headers['x-csrf-token'] = jar.get('emni_csrf');
  if (body !== undefined) headers['content-type'] = 'application/json';
  const started = performance.now();
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const latencyMs = performance.now() - started;
  for (const sc of res.headers.getSetCookie?.() ?? []) {
    const pair = sc.split(';')[0];
    const i = pair.indexOf('=');
    const k = pair.slice(0, i);
    const v = pair.slice(i + 1);
    if (v === '') jar.delete(k);
    else jar.set(k, v);
  }
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, body: json, latencyMs };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const email = `timing+${Date.now()}@emni.dev`;
await req('GET', '/auth/csrf');
const registered = await req('POST', '/auth/register', {
  email,
  password: '1234',
  name: 'Timing Author',
  timezone: 'UTC',
});
const authorId = registered.body?.data?.id;
if (!authorId) {
  console.error('Could not register the timing author:', JSON.stringify(registered.body));
  process.exit(1);
}

const created = await req('POST', '/notes', {
  title: `Queue timing ${Date.now()}`,
  content: '<p>Measuring the publish pipeline.</p>',
  category: 'DAILY',
});
const noteId = created.body?.data?.id;

const queueStart = performance.now();
const queued = await req('POST', `/notes/${noteId}/queue`);
const queueMs = performance.now() - queueStart;

const postStart = performance.now();
const posted = await req('POST', '/queue/post-all');
const postMs = performance.now() - postStart;

let status = 'QUEUED';
let polls = 0;
let publishMs = null;
while (polls < 60) {
  await sleep(100);
  polls += 1;
  const note = await req('GET', `/notes/${noteId}`);
  status = note.body?.data?.status;
  if (status === 'PENDING_REVIEW' || status === 'PUBLISHED' || status === 'FAILED') {
    publishMs = performance.now() - postStart;
    break;
  }
}

const jobs = await req('GET', '/queue?page=1&perPage=1');
const queueUsed = jobs.body?.pageInfo?.total;
const runs = await req('GET', `/notes/${noteId}/jobs`);
const run = runs.body?.data?.[0];

console.log('Queue timing');
console.log('  queue request        ', `${queueMs.toFixed(1)} ms`, `(status ${queued.status})`);
console.log('  post-all request     ', `${postMs.toFixed(1)} ms`, `(status ${posted.status}, added ${posted.body?.data?.added})`);
console.log('  publish to terminal  ', publishMs === null ? 'timeout' : `${publishMs.toFixed(0)} ms`, `(status ${status}, ${polls} polls)`);
if (run?.startedAt && run?.finishedAt) {
  console.log(
    '  worker time          ',
    `${new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime()} ms`,
    `(attempts ${run.attempts})`,
  );
}
console.log('  queue released       ', queueUsed === 0 ? 'yes' : `no (used ${queueUsed})`);

// cleanup
await req('POST', '/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
await req('GET', '/auth/csrf');
const deleted = await req('DELETE', `/users/${authorId}`);
console.log('  cleanup              ', deleted.status === 204 ? 'ok' : `failed (${deleted.status})`);

if (status !== 'PENDING_REVIEW' || queueUsed !== 0) process.exitCode = 1;
