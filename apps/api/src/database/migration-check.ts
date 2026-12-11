import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** One entry of the bundled `drizzle/meta/_journal.json` (plus the SQL hash). */
export interface BundledMigration {
  tag: string;
  /** Journal `when` value; drizzle stores it as `created_at` in the migrations table. */
  when: number;
  /** sha256 of the migration SQL file, exactly as drizzle computes it. */
  hash: string;
}

/** One row of `drizzle.__drizzle_migrations`. */
export interface AppliedMigration {
  hash: string;
  createdAt: number;
}

export type MigrationState = 'ok' | 'behind' | 'ahead' | 'diverged';

export interface MigrationComparison {
  /** True only when the applied migrations exactly match the bundled ones. */
  ok: boolean;
  state: MigrationState;
  appliedCount: number;
  bundledCount: number;
  /** Rows in the database that this build has no journal entry for. */
  unknownApplied: AppliedMigration[];
  /** Bundled migrations that the database has not applied yet. */
  missingApplied: BundledMigration[];
  /** Entries where the same migration was applied with a different SQL hash. */
  hashMismatches: Array<{ tag: string; when: number; appliedHash: string; bundledHash: string }>;
}

interface JournalEntry {
  idx: number;
  when: number;
  tag: string;
}

interface JournalFile {
  entries: JournalEntry[];
}

/**
 * Pure comparison used by the startup guard. It never throws so it is easy to test
 * and to log in full when the app refuses to start.
 */
export function compareMigrationState(
  applied: AppliedMigration[],
  bundled: BundledMigration[],
): MigrationComparison {
  const bundledByWhen = new Map(bundled.map((migration) => [migration.when, migration]));
  const appliedByWhen = new Map(applied.map((migration) => [migration.createdAt, migration]));

  const unknownApplied = applied.filter((migration) => !bundledByWhen.has(migration.createdAt));
  const missingApplied = bundled.filter((migration) => !appliedByWhen.has(migration.when));

  const hashMismatches = applied.flatMap((migration) => {
    const match = bundledByWhen.get(migration.createdAt);
    if (!match || match.hash === migration.hash) return [];
    return [
      {
        tag: match.tag,
        when: match.when,
        appliedHash: migration.hash,
        bundledHash: match.hash,
      },
    ];
  });

  const latestBundledWhen = bundled.length > 0 ? Math.max(...bundled.map((m) => m.when)) : null;
  const appliedNewerThanBuild =
    latestBundledWhen !== null && applied.some((migration) => migration.createdAt > latestBundledWhen);

  let state: MigrationState = 'ok';
  if (hashMismatches.length > 0) {
    state = 'diverged';
  } else if (unknownApplied.length > 0 || appliedNewerThanBuild) {
    state = 'ahead';
  } else if (missingApplied.length > 0) {
    state = 'behind';
  }

  return {
    ok: state === 'ok',
    state,
    appliedCount: applied.length,
    bundledCount: bundled.length,
    unknownApplied,
    missingApplied,
    hashMismatches,
  };
}

/** Reads the journal and hashes each migration SQL file the same way drizzle does. */
export function loadBundledMigrations(journalPath: string): BundledMigration[] {
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as JournalFile;
  if (!Array.isArray(journal.entries)) {
    throw new Error(`Migration journal at ${journalPath} has no entries array`);
  }
  const migrationsDir = resolve(journalPath, '..', '..');

  return journal.entries.map((entry) => {
    const sqlPath = resolve(migrationsDir, `${entry.tag}.sql`);
    if (!existsSync(sqlPath)) {
      throw new Error(`Migration journal entry ${entry.tag} has no SQL file at ${sqlPath}`);
    }
    const sql = readFileSync(sqlPath, 'utf8');
    return {
      tag: entry.tag,
      when: entry.when,
      // Drizzle hashes the migration file content as it was applied. Git checks the
      // same file out with CRLF on Windows, so normalize before hashing or every
      // Windows checkout would look like a hash mismatch.
      hash: createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex'),
    };
  });
}

/**
 * Finds the bundled journal from both `tsx`/`src` runs and compiled `dist` runs.
 * Returns null when no candidate exists so the caller can warn instead of crash.
 */
export function resolveJournalPath(): string | null {
  const candidates: string[] = [];
  const cwd = process.cwd();
  candidates.push(resolve(cwd, 'drizzle', 'meta', '_journal.json'));
  candidates.push(resolve(cwd, 'apps', 'api', 'drizzle', 'meta', '_journal.json'));

  // src/database and dist/database are both two levels below apps/api.
  if (typeof __dirname === 'string') {
    candidates.push(resolve(__dirname, '..', '..', 'drizzle', 'meta', '_journal.json'));
    candidates.push(resolve(__dirname, '..', '..', '..', 'drizzle', 'meta', '_journal.json'));
  }

  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}
