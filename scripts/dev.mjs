#!/usr/bin/env node
/**
 * One command local dev: `pnpm dev`.
 *
 *   1. creates .env from .env.example (random secrets) when missing
 *   2. runs pnpm install when node_modules is missing
 *   3. checks that ports 3100 (web) and the API port (4000) are free
 *   4. checks Docker, starts Postgres + Redis (docker compose up -d --wait)
 *   5. creates the database named in DATABASE_URL when it is missing (local only)
 *   6. builds @emni/shared, runs migrations, seeds when the users table is empty
 *   7. starts API + web (turbo run dev --parallel), waits until both answer,
 *      prints the URLs and demo accounts, opens the browser
 *   8. Ctrl+C stops the whole process tree, so no node process keeps a port
 *
 * Flags: --no-open (or EMNI_NO_OPEN=1, or CI) skips the browser. --help.
 * Node built-ins only; works on Windows, macOS and Linux.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE = join(ROOT, '.env');
const ENV_EXAMPLE = join(ROOT, '.env.example');
const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const WEB_PORT = 3100;
/** After this the script says what is missing, then keeps waiting (a slow machine is not a failure). */
const READY_TIMEOUT_MS = 240_000;
const SHUTDOWN_GRACE_MS = 5_000;
const CONTAINERS = ['emni-postgres', 'emni-redis'];
const DEMO_ACCOUNTS = [
  ['admin@gmail.com', 'admin'],
  ['moderator@gmail.com', 'moderator'],
  ['user@gmail.com', 'author'],
  ['viewer@emni.dev', 'viewer'],
];

const args = new Set(process.argv.slice(2));
if (args.has('--help') || args.has('-h')) {
  console.log(`Usage: pnpm dev [--no-open]

Starts Postgres + Redis (Docker), prepares the database, then runs API and web.
  --no-open        do not open the browser (also EMNI_NO_OPEN=1 or CI=true)
  pnpm dev:apps    only start the apps (turbo run dev --parallel), no checks`);
  process.exit(0);
}

/* -------------------------------------------------------------------------- */
/* Output                                                                     */
/* -------------------------------------------------------------------------- */

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : String(text));
const green = paint('32');
const red = paint('31');
const yellow = paint('33');
const cyan = paint('36');
const dim = paint('2');
const bold = paint('1');

const say = (line = '') => process.stdout.write(`${line}\n`);

function took(ms) {
  return dim(ms >= 1000 ? `(${(ms / 1000).toFixed(1)} s)` : `(${ms} ms)`);
}

/** A failed step: printed as ✖ with an optional hint, then the script exits 1. */
class StepError extends Error {
  constructor(message, hint) {
    super(message);
    this.hint = hint;
  }
}

/** Runs one step and prints `✔ text (1.2 s)` or `✖ text`. `work` returns the ✔ text. */
async function step(label, work) {
  const started = Date.now();
  try {
    const text = (await work()) ?? label;
    say(`${green('✔')} ${text} ${took(Date.now() - started)}`);
  } catch (error) {
    say(`${red('✖')} ${label}: ${error instanceof Error ? error.message : String(error)} ${took(Date.now() - started)}`);
    if (error instanceof StepError && error.hint) {
      for (const line of String(error.hint).split('\n')) say(`  ${yellow(line)}`);
    } else if (!(error instanceof StepError) && error?.stack) {
      say(dim(error.stack));
    }
    process.exit(1);
  }
}

/* -------------------------------------------------------------------------- */
/* Processes                                                                  */
/* -------------------------------------------------------------------------- */

/** Runs a command, captures its output. Never throws for a non-zero exit. */
function run(command, commandArgs, options = {}) {
  return new Promise((resolve) => {
    let output = '';
    let child;
    try {
      child = spawn(command, commandArgs, {
        cwd: ROOT,
        env: process.env,
        stdio: options.inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
        shell: options.shell ?? false,
        windowsHide: true,
      });
    } catch (error) {
      resolve({ code: -1, output: String(error), missing: true });
      return;
    }
    const timer = options.timeoutMs
      ? setTimeout(() => {
          output += `\n(timed out after ${options.timeoutMs} ms)`;
          killTree(child.pid, true);
        }, options.timeoutMs)
      : null;
    child.stdout?.on('data', (chunk) => (output += chunk));
    child.stderr?.on('data', (chunk) => (output += chunk));
    child.on('error', (error) => {
      if (timer) clearTimeout(timer);
      resolve({ code: -1, output: `${output}${error.message}`, missing: error.code === 'ENOENT' });
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? -1, output });
    });
  });
}

/** How to call pnpm without a shell: the binary that runs this script, else `pnpm` via the shell. */
function pnpmCommand(pnpmArgs) {
  const execPath = process.env.npm_execpath;
  if (execPath && /pnpm/i.test(execPath) && existsSync(execPath)) {
    return /\.(c|m)?js$/i.test(execPath)
      ? { command: process.execPath, args: [execPath, ...pnpmArgs], shell: false }
      : { command: execPath, args: pnpmArgs, shell: false };
  }
  // Only fixed arguments reach the shell (needed for pnpm.cmd on Windows).
  return { command: ['pnpm', ...pnpmArgs].join(' '), args: [], shell: true };
}

function runPnpm(pnpmArgs, options = {}) {
  const { command, args: finalArgs, shell } = pnpmCommand(pnpmArgs);
  return run(command, finalArgs, { ...options, shell });
}

function tail(output, lines = 25) {
  return output.trim().split(/\r?\n/).slice(-lines).join('\n');
}

/** Kills a process and everything it started. Windows: taskkill /T /F. Unix: the whole subtree. */
function killTree(pid, force = false) {
  if (!pid) return;
  if (IS_WIN) {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    return;
  }
  const pids = [...descendants(pid), pid];
  for (const target of pids) {
    try {
      process.kill(target, force ? 'SIGKILL' : 'SIGTERM');
    } catch {
      /* already gone */
    }
  }
}

function descendants(pid) {
  const result = spawnSync('ps', ['-A', '-o', 'pid=', '-o', 'ppid='], { encoding: 'utf8' });
  if (result.status !== 0) return [];
  const children = new Map();
  for (const line of result.stdout.split('\n')) {
    const [child, parent] = line.trim().split(/\s+/).map(Number);
    if (!child || !parent) continue;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(child);
  }
  const found = [];
  const stack = [pid];
  while (stack.length) {
    for (const child of children.get(stack.pop()) ?? []) {
      found.push(child);
      stack.push(child);
    }
  }
  return found;
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* .env                                                                       */
/* -------------------------------------------------------------------------- */

function parseEnv(text) {
  const env = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[line.slice(0, eq).trim()] = value;
  }
  return env;
}

/** Password of an existing emni-postgres container: its data volume only accepts that one. */
function existingPostgresPassword() {
  const result = spawnSync('docker', ['inspect', '--format', '{{range .Config.Env}}{{println .}}{{end}}', 'emni-postgres'], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.status !== 0) return null;
  const line = result.stdout.split(/\r?\n/).find((entry) => entry.startsWith('POSTGRES_PASSWORD='));
  return line ? line.slice('POSTGRES_PASSWORD='.length) : null;
}

function createEnvFile() {
  if (!existsSync(ENV_EXAMPLE)) throw new StepError('.env.example is missing', 'Restore it from git: git checkout -- .env.example');
  const reused = existingPostgresPassword();
  const password = reused ?? randomBytes(18).toString('base64url');
  const hex = () => randomBytes(32).toString('hex');
  const text = readFileSync(ENV_EXAMPLE, 'utf8')
    .replace(/^POSTGRES_PASSWORD=.*$/m, `POSTGRES_PASSWORD=${password}`)
    .replace(/^JWT_ACCESS_SECRET=.*$/m, `JWT_ACCESS_SECRET=${hex()}`)
    .replace(/^JWT_REFRESH_SECRET=.*$/m, `JWT_REFRESH_SECRET=${hex()}`)
    .replace(/^((?:DIRECT_)?DATABASE_URL=postgres(?:ql)?:\/\/[^:]+:)<password>@/gm, `$1${encodeURIComponent(password)}@`);
  writeFileSync(ENV_FILE, text);
  return reused
    ? 'created .env from .env.example (password of the existing emni-postgres container, new JWT secrets)'
    : 'created .env from .env.example (random Postgres password and JWT secrets)';
}

function isLocalHost(host) {
  return ['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0'].includes(host);
}

/* -------------------------------------------------------------------------- */
/* Ports                                                                      */
/* -------------------------------------------------------------------------- */

function canConnect(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const done = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(700, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

function canListen(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', (error) => resolve(error.code !== 'EADDRINUSE' && error.code !== 'EACCES'));
    server.listen({ port }, () => server.close(() => resolve(true)));
  });
}

async function isPortBusy(port) {
  // Connect probes first, then the listen probe: run together, the probe server would
  // accept our own connection and every port would look busy.
  const [v4, v6] = await Promise.all([canConnect(port, '127.0.0.1'), canConnect(port, '::1')]);
  if (v4 || v6) return true;
  return !(await canListen(port));
}

/** PIDs listening on a port (best effort). */
function listeningPids(port) {
  if (IS_WIN) {
    const result = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true });
    const result6 = spawnSync('netstat', ['-ano', '-p', 'tcpv6'], { encoding: 'utf8', windowsHide: true });
    const pids = new Set();
    for (const line of `${result.stdout ?? ''}\n${result6.stdout ?? ''}`.split(/\r?\n/)) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 5 && /LISTEN/i.test(parts[3]) && parts[1].endsWith(`:${port}`)) {
        const pid = Number(parts[4]);
        if (pid > 4) pids.add(pid);
      }
    }
    return [...pids];
  }
  const result = spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' });
  return (result.stdout ?? '')
    .split('\n')
    .map(Number)
    .filter((pid) => pid > 0);
}

function processName(pid) {
  if (IS_WIN) {
    const result = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true });
    const match = /^"([^"]+)"/.exec((result.stdout ?? '').trim());
    return match ? match[1] : null;
  }
  const result = spawnSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' });
  return (result.stdout ?? '').trim() || null;
}

/* -------------------------------------------------------------------------- */
/* Docker                                                                     */
/* -------------------------------------------------------------------------- */

async function composeCommand() {
  const v2 = await run('docker', ['compose', 'version']);
  if (v2.code === 0) return { command: 'docker', prefix: ['compose'] };
  const v1 = await run('docker-compose', ['version']);
  if (v1.code === 0) return { command: 'docker-compose', prefix: [] };
  throw new StepError('Docker Compose is not available', 'Install Docker Desktop (it ships with Compose v2).');
}

async function containerStates() {
  const result = await run('docker', [
    'inspect',
    '--format',
    '{{.Name}} {{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}',
    ...CONTAINERS,
  ]);
  const states = new Map();
  for (const line of result.output.split(/\r?\n/)) {
    const [name, status, health] = line.trim().split(/\s+/);
    if (name && status) states.set(name.replace(/^\//, ''), { status, health });
  }
  return states;
}

async function allHealthy() {
  const states = await containerStates();
  return CONTAINERS.every((name) => {
    const state = states.get(name);
    return state?.status === 'running' && (state.health === 'healthy' || state.health === 'none');
  });
}

async function waitHealthy(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await allHealthy()) return;
    await sleep(1000);
  }
  const states = await containerStates();
  const detail = CONTAINERS.map((name) => `${name}: ${states.get(name)?.health ?? states.get(name)?.status ?? 'missing'}`).join(', ');
  throw new StepError(`containers did not become healthy in ${timeoutMs / 1000} s (${detail})`, 'Check them with: docker compose logs postgres redis');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* -------------------------------------------------------------------------- */
/* Postgres (via the api package's pg dependency)                             */
/* -------------------------------------------------------------------------- */

function loadPg() {
  const requireFromApi = createRequire(join(ROOT, 'apps', 'api', 'package.json'));
  const pg = requireFromApi('pg');
  return pg.default ?? pg;
}

async function withPg(connectionString, work, attempts = 10) {
  const { Client } = loadPg();
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const client = new Client({ connectionString, connectionTimeoutMillis: 5_000 });
    try {
      await client.connect();
      try {
        return await work(client);
      } finally {
        await client.end().catch(() => undefined);
      }
    } catch (error) {
      lastError = error;
      // Wrong password or missing database will not fix itself; anything else may be startup.
      if (['28P01', '3D000', '42P01', '42501'].includes(error?.code)) throw error;
      await sleep(1000);
    }
  }
  throw lastError;
}

function pgHint(error) {
  if (error?.code === '28P01') {
    return [
      'Postgres rejected the password in DATABASE_URL.',
      'The emni-postgres data volume keeps the password it was first created with.',
      'Put that password in .env (POSTGRES_PASSWORD, DATABASE_URL, DIRECT_DATABASE_URL),',
      'or reset the local data (deletes it): docker compose down -v, then pnpm dev.',
    ].join('\n');
  }
  return 'Check DATABASE_URL in .env and that the emni-postgres container is healthy.';
}

/* -------------------------------------------------------------------------- */
/* HTTP readiness                                                             */
/* -------------------------------------------------------------------------- */

async function answers(url, { okOnly, timeoutMs }) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'manual' });
    await response.arrayBuffer().catch(() => undefined);
    return okOnly ? response.ok : true;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Main                                                                       */
/* -------------------------------------------------------------------------- */

const started = Date.now();
say(bold(`Emni Note · dev ${dim(`(node ${process.versions.node}, ${process.platform})`)}`));

// 1. .env
let createdEnv = false;
await step('.env', () => {
  if (existsSync(ENV_FILE)) return '.env found';
  createdEnv = true;
  return createEnvFile();
});
const env = { ...parseEnv(readFileSync(ENV_FILE, 'utf8')) };
const apiPort = Number(env.API_PORT || 4000);
const databaseUrl = env.DATABASE_URL;
const redisUrl = env.REDIS_URL;
if (!databaseUrl || databaseUrl.includes('<password>')) {
  await step('.env', () => {
    throw new StepError('DATABASE_URL is missing or still has <password>', 'Fill POSTGRES_PASSWORD, DATABASE_URL and DIRECT_DATABASE_URL in .env (or delete .env and run pnpm dev to generate one).');
  });
}
const dbUrl = new URL(databaseUrl);
const dbHost = dbUrl.hostname;
const dbName = decodeURIComponent(dbUrl.pathname.replace(/^\//, '')) || 'postgres';
const redisHost = redisUrl ? new URL(redisUrl).hostname : 'localhost';
const localDb = isLocalHost(dbHost);
const needsDocker = localDb || isLocalHost(redisHost);

// 2. node_modules
await step('dependencies', async () => {
  if (existsSync(join(ROOT, 'node_modules')) && existsSync(join(ROOT, 'apps', 'api', 'node_modules'))) {
    return 'dependencies installed';
  }
  say(dim('  node_modules is missing, running pnpm install …'));
  const result = await runPnpm(['install'], { inherit: true });
  if (result.code !== 0) throw new StepError('pnpm install failed', 'Fix the error above, then run pnpm dev again.');
  return 'pnpm install done';
});

// 3. Ports (checked early: failing here is instant, failing after migrations is not)
await step('ports', async () => {
  const busy = [];
  for (const [port, what] of [
    [WEB_PORT, 'web'],
    [apiPort, 'API'],
  ]) {
    if (await isPortBusy(port)) busy.push({ port, what });
  }
  if (busy.length === 0) return `ports ${WEB_PORT} (web) and ${apiPort} (API) are free`;
  const lines = busy.map(({ port, what }) => {
    const owners = listeningPids(port).map((pid) => `${processName(pid) ?? 'process'} (PID ${pid})`);
    return `port ${port} (${what}) is in use${owners.length ? ` by ${owners.join(', ')}` : ''}`;
  });
  const pids = busy.flatMap(({ port }) => listeningPids(port));
  const killHint = pids.length
    ? IS_WIN
      ? `Stop it, e.g.: taskkill /PID ${pids.join(' /PID ')} /T /F`
      : `Stop it, e.g.: kill ${pids.join(' ')}`
    : 'Stop the program that uses it.';
  throw new StepError(lines.join('; '), `Is pnpm dev already running in another terminal?\n${killHint}`);
});

// 4. Docker
if (needsDocker) {
  await step('Docker', async () => {
    const result = await run('docker', ['info', '--format', '{{.ServerVersion}}'], { timeoutMs: 60_000 });
    if (result.output.includes('(timed out after')) {
      throw new StepError(
        'Docker did not answer within 60 s',
        'Docker Desktop may still be starting or the machine is very busy. Wait a moment, then run pnpm dev again.',
      );
    }
    if (result.missing) {
      throw new StepError('Docker is not installed', 'Install Docker Desktop: https://www.docker.com/products/docker-desktop/');
    }
    if (result.code !== 0) {
      const hint = IS_WIN
        ? 'Start Docker Desktop from the Start menu, wait until it says "Engine running", then run pnpm dev again.'
        : IS_MAC
          ? 'Start Docker Desktop (or colima start), wait until it is running, then run pnpm dev again.'
          : 'Start the Docker daemon (sudo systemctl start docker), then run pnpm dev again.';
      throw new StepError('Docker is not running', hint);
    }
    return `Docker is running (engine ${result.output.trim()})`;
  });

  // 5. Containers
  await step('containers', async () => {
    if (await allHealthy()) return `${CONTAINERS.join(' and ')} already running and healthy`;
    const compose = await composeCommand();
    const up = await run(compose.command, [...compose.prefix, 'up', '-d', '--wait'], { timeoutMs: 180_000 });
    if (up.code === 0) return `${CONTAINERS.join(' and ')} started and healthy (docker compose up -d --wait)`;
    if (/unknown flag|wait/i.test(up.output) && !/unhealthy|error response/i.test(up.output)) {
      // Older Compose without --wait: start, then poll the health checks.
      const plain = await run(compose.command, [...compose.prefix, 'up', '-d'], { timeoutMs: 180_000 });
      if (plain.code !== 0) throw new StepError('docker compose up -d failed', tail(plain.output));
      await waitHealthy(90_000);
      return `${CONTAINERS.join(' and ')} started and healthy`;
    }
    const conflict = /already in use by container/i.test(up.output);
    throw new StepError(
      'docker compose up -d --wait failed',
      `${tail(up.output, 15)}${conflict ? '\nAnother compose project owns these containers: start them with docker start emni-postgres emni-redis' : ''}`,
    );
  });
} else {
  say(`${green('✔')} Postgres and Redis are remote, Docker not needed ${took(0)}`);
}

// 6. Database
await step('database', async () => {
  if (!localDb) {
    await withPg(databaseUrl, (client) => client.query('select 1')).catch((error) => {
      throw new StepError(`cannot reach ${dbHost}/${dbName}: ${error.message}`, pgHint(error));
    });
    return `database ${dbName} reachable on ${dbHost}`;
  }
  if (!/^[A-Za-z0-9_-]+$/.test(dbName)) throw new StepError(`unsupported database name "${dbName}"`, 'Use letters, digits, _ or - in DATABASE_URL.');
  const admin = new URL(databaseUrl);
  admin.pathname = '/postgres';
  const created = await withPg(admin.toString(), async (client) => {
    const { rowCount } = await client.query('select 1 from pg_database where datname = $1', [dbName]);
    if (rowCount > 0) return false;
    await client.query(`create database "${dbName}"`);
    return true;
  }).catch((error) => {
    if (error instanceof StepError) throw error;
    throw new StepError(`cannot connect to Postgres on ${dbHost}:${dbUrl.port || 5432}: ${error.message}`, pgHint(error));
  });
  return created ? `database ${dbName} created` : `database ${dbName} exists`;
});

// 7. Shared package
await step('@emni/shared', async () => {
  const result = await runPnpm(['--filter', '@emni/shared', 'build'], { timeoutMs: 180_000 });
  if (result.code !== 0) throw new StepError('build failed', tail(result.output));
  return '@emni/shared built';
});

// 8. Migrations
await step('migrations', async () => {
  const result = await runPnpm(['db:migrate'], { timeoutMs: 180_000 });
  if (result.code !== 0) throw new StepError('pnpm db:migrate failed', tail(result.output));
  const applied = await withPg(databaseUrl, (client) =>
    client.query('select count(*)::int as count from drizzle.__drizzle_migrations'),
  )
    .then(({ rows }) => rows[0]?.count)
    .catch(() => undefined);
  return `migrations up to date${applied === undefined ? '' : ` (${applied} applied)`}`;
});

// 9. Seed
await step('seed', async () => {
  const users = await withPg(databaseUrl, (client) => client.query('select count(*)::int as count from users')).then(
    ({ rows }) => rows[0]?.count ?? 0,
  );
  if (users > 0) return `seed skipped (${users} users already)`;
  const result = await runPnpm(['db:seed'], { timeoutMs: 180_000 });
  if (result.code !== 0) throw new StepError('pnpm db:seed failed', tail(result.output));
  return 'demo data seeded (users table was empty)';
});

say(dim(`  ready to start after ${((Date.now() - started) / 1000).toFixed(1)} s, launching API and web …`));

// 10. Start API + web
function startApps() {
  try {
    const turboBin = createRequire(join(ROOT, 'package.json')).resolve('turbo/bin/turbo');
    // Node runs turbo's launcher directly: no shell, so no "Terminate batch job (Y/N)?" on Windows.
    return spawn(process.execPath, [turboBin, 'run', 'dev', '--parallel'], { cwd: ROOT, stdio: 'inherit', env: process.env });
  } catch {
    const { command, args: pnpmArgs, shell } = pnpmCommand(['exec', 'turbo', 'run', 'dev', '--parallel']);
    return spawn(command, pnpmArgs, { cwd: ROOT, stdio: 'inherit', env: process.env, shell });
  }
}

const child = startApps();
let stopping = false;
let serverPids = [];

child.on('exit', (code, signal) => {
  if (stopping) return;
  say(`${red('✖')} turbo exited (${signal ?? `code ${code}`}); stopping`);
  void shutdown('turbo exited', code ?? 1);
});

const apiReadyUrl = `http://127.0.0.1:${apiPort}/api/v1/health/ready`;
const webUrl = `http://localhost:${WEB_PORT}`;

const readiness = { apiUp: false, webUp: false };

/** Polls until both answer or `deadline` passes. Returns true when both are up. */
async function waitForApps(deadline, since) {
  while (!stopping && Date.now() < deadline && !(readiness.apiUp && readiness.webUp)) {
    if (!readiness.apiUp && (await answers(apiReadyUrl, { okOnly: true, timeoutMs: 3_000 }))) {
      readiness.apiUp = true;
      say(`${green('✔')} API answers ${apiReadyUrl.replace('127.0.0.1', 'localhost')} ${took(Date.now() - since)}`);
    }
    // The first request compiles the home page, so it may take a while: that is the warm-up.
    if (
      !readiness.webUp &&
      (await canConnect(WEB_PORT, 'localhost')) &&
      (await answers(webUrl, { okOnly: false, timeoutMs: 90_000 }))
    ) {
      readiness.webUp = true;
      say(`${green('✔')} web answers ${webUrl} ${took(Date.now() - since)}`);
    }
    if (!(readiness.apiUp && readiness.webUp)) await sleep(1000);
  }
  return readiness.apiUp && readiness.webUp;
}

function readyBox() {
  const rows = [
    bold('Emni Note is running'),
    '',
    `Web     ${cyan(webUrl)}`,
    `API     ${cyan(`http://localhost:${apiPort}/api/v1`)}`,
    `Health  ${cyan(`http://localhost:${apiPort}/api/v1/health/ready`)}`,
    '',
    `Demo accounts ${dim('(password 1234)')}`,
    ...DEMO_ACCOUNTS.map(([email, role]) => `  ${email.padEnd(21)}${dim(role)}`),
    '',
    dim('Ctrl+C stops API, web and every child process.'),
  ];
  const visible = (text) => text.replace(/\x1b\[[0-9;]*m/g, '');
  const width = Math.max(...rows.map((row) => visible(row).length)) + 2;
  const line = '─'.repeat(width + 2);
  say('');
  say(green(`╭${line}╮`));
  for (const row of rows) say(`${green('│')}  ${row}${' '.repeat(width - visible(row).length)}${green('│')}`);
  say(green(`╰${line}╯`));
  say('');
}

function openBrowser(url) {
  const noOpen =
    args.has('--no-open') ||
    ['1', 'true'].includes(String(process.env.EMNI_NO_OPEN ?? '').toLowerCase()) ||
    (process.env.CI && process.env.CI !== 'false');
  if (noOpen) {
    say(dim(`  browser not opened (--no-open, EMNI_NO_OPEN or CI); visit ${url}`));
    return;
  }
  const [command, commandArgs, extra] = IS_WIN
    ? ['cmd', ['/c', 'start', '""', url], { windowsVerbatimArguments: true }]
    : IS_MAC
      ? ['open', [url], {}]
      : ['xdg-open', [url], {}];
  try {
    const opener = spawn(command, commandArgs, { stdio: 'ignore', detached: true, windowsHide: true, ...extra });
    opener.on('error', () => say(dim(`  could not open a browser; visit ${url}`)));
    opener.unref();
  } catch {
    say(dim(`  could not open a browser; visit ${url}`));
  }
}

/* 12. Shutdown: graceful first (Ctrl+C already reached every console process), then force. */
async function shutdown(reason, exitCode = 0) {
  if (stopping) return;
  stopping = true;
  say('');
  say(yellow(`■ stopping (${reason}) …`));
  const graceEnd = Date.now() + (reason === 'SIGINT' ? SHUTDOWN_GRACE_MS : 0);
  while (child.exitCode === null && child.signalCode === null && Date.now() < graceEnd) await sleep(200);

  killTree(child.pid);
  // Servers whose parent already exited are no longer in the tree: kill them by PID.
  for (const pid of serverPids) if (isAlive(pid)) killTree(pid, true);
  if (!IS_WIN) {
    await sleep(1500);
    killTree(child.pid, true);
  }
  // Last resort: the ports were free at start, so whatever listens now is ours.
  for (const port of [WEB_PORT, apiPort]) {
    for (const pid of listeningPids(port)) killTree(pid, true);
  }
  await sleep(300);
  const left = [WEB_PORT, apiPort].filter((port) => listeningPids(port).length > 0);
  say(left.length ? red(`✖ still listening on ${left.join(', ')}`) : green(`✔ stopped; ports ${WEB_PORT} and ${apiPort} are free`));
  process.exit(exitCode);
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  process.on(signal, () => {
    if (stopping && signal === 'SIGINT') {
      killTree(child.pid, true);
      process.exit(130);
    }
    void shutdown(signal);
  });
}
// Process managers on Windows (no POSIX signals) ask for a graceful stop with this message.
process.on('message', (message) => {
  if (message === 'shutdown') void shutdown('shutdown message');
});

function announceReady() {
  serverPids = [...listeningPids(WEB_PORT), ...listeningPids(apiPort)];
  readyBox();
  say(dim(`  total ${((Date.now() - started) / 1000).toFixed(1)} s${createdEnv ? ' · .env was created for you' : ''}`));
  openBrowser(webUrl);
}

const waitStarted = Date.now();
if (await waitForApps(waitStarted + READY_TIMEOUT_MS, waitStarted)) {
  announceReady();
} else if (!stopping) {
  const missing = [!readiness.apiUp && `API (${apiReadyUrl})`, !readiness.webUp && `web (${webUrl})`]
    .filter(Boolean)
    .join(' and ');
  say(`${yellow('⚠')} ${missing} not answering after ${READY_TIMEOUT_MS / 1000} s`);
  say(yellow('  Scroll up for the first FATAL / Error line of the API or web output.'));
  say(yellow('  Still waiting: the watchers reload when you fix it. Ctrl+C stops everything.'));
  if (await waitForApps(Number.POSITIVE_INFINITY, waitStarted)) announceReady();
}
