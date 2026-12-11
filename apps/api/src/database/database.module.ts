import {
  Global,
  Inject,
  Injectable,
  Module,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { Logger as PinoLogger } from 'pino';
import { LOGGER } from '../common/logger';
import * as schema from './schema';
import type { DatabaseSchema } from './schema';
import {
  compareMigrationState,
  loadBundledMigrations,
  resolveJournalPath,
  type AppliedMigration,
  type BundledMigration,
  type MigrationComparison,
} from './migration-check';

const MISSING_RELATION_CODES = new Set(['42P01', '3F000']);

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  readonly pool: Pool;
  readonly db: NodePgDatabase<DatabaseSchema>;

  constructor(private readonly config: ConfigService) {
    const connectionString = this.config.getOrThrow<string>('DATABASE_URL');
    const needsSsl = /sslmode=(require|verify-full)/.test(connectionString);
    this.pool = new Pool({
      connectionString,
      max: 8,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 15_000,
      application_name: 'emni-api',
      ssl: needsSsl ? { rejectUnauthorized: true } : undefined,
    });

    this.pool.on('error', (error) => {
      this.logger.error(`Idle Postgres client error: ${error.message}`);
    });

    this.db = drizzle(this.pool, { schema });
  }

  async ping(): Promise<number> {
    const started = Date.now();
    await this.pool.query('select 1');
    return Date.now() - started;
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end().catch(() => undefined);
  }
}

/**
 * Refuses to start when the database has migrations this build does not know about.
 * That is exactly how an old API ended up writing to a schema whose unique index had
 * been dropped: it booted against a newer database and its upsert failed at runtime.
 * Failing here turns that into a loud, immediate startup error instead.
 */
@Injectable()
export class MigrationGuard implements OnApplicationBootstrap {
  constructor(
    private readonly database: DatabaseService,
    @Inject(LOGGER) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const journalPath = resolveJournalPath();
    if (!journalPath) {
      this.logger.warn(
        { event: 'db.migration.journal_missing' },
        'Could not find the bundled migration journal; skipping the schema guard',
      );
      return;
    }

    let bundled: BundledMigration[];
    try {
      bundled = loadBundledMigrations(journalPath);
    } catch (error) {
      // A packaging problem must not take the API down; the DB check simply cannot run.
      this.logger.warn(
        { event: 'db.migration.journal_unreadable', journalPath, err: this.describe(error) },
        'Could not read the bundled migration journal; skipping the schema guard',
      );
      return;
    }

    let applied: AppliedMigration[];
    try {
      applied = await this.readAppliedMigrations();
    } catch (error) {
      this.logger.fatal(
        { event: 'db.migration.check_failed', err: this.describe(error) },
        'Could not read the database migration history',
      );
      throw error;
    }

    const result = compareMigrationState(applied, bundled);
    this.report(result, journalPath);
    if (!result.ok && result.state !== 'behind') {
      // Throw so bootstrap fails and main.ts exits instead of leaving a queue consumer alive.
      throw new Error(this.fatalMessage(result));
    }
  }

  private async readAppliedMigrations(): Promise<AppliedMigration[]> {
    try {
      const { rows } = await this.database.pool.query<{ hash: string; created_at: string | number }>(
        'select hash, created_at from drizzle.__drizzle_migrations order by created_at asc',
      );
      return rows.map((row) => ({ hash: row.hash, createdAt: Number(row.created_at) }));
    } catch (error) {
      if (MISSING_RELATION_CODES.has(this.errorCode(error))) {
        // Fresh database: all bundled migrations are simply still pending.
        return [];
      }
      throw error;
    }
  }

  private report(result: MigrationComparison, journalPath: string): void {
    const details = {
      event: 'db.migration.checked',
      journalPath,
      state: result.state,
      appliedCount: result.appliedCount,
      bundledCount: result.bundledCount,
      unknownApplied: result.unknownApplied,
      missingApplied: result.missingApplied.map((migration) => migration.tag),
      hashMismatches: result.hashMismatches,
    };

    if (result.state === 'ok') {
      this.logger.info(details, 'Database migrations match this build');
      return;
    }
    if (result.state === 'behind') {
      this.logger.warn(details, 'Database is behind the bundled migrations; run db:migrate');
      return;
    }
    this.logger.fatal(details, 'Database schema is ahead of this build');
  }

  private fatalMessage(result: MigrationComparison): string {
    if (result.state === 'diverged') {
      return `Database migration hashes do not match this build (${result.hashMismatches
        .map((mismatch) => mismatch.tag)
        .join(', ')})`;
    }
    const unknown = result.unknownApplied.map((migration) => migration.createdAt).join(', ');
    return `Database has ${result.unknownApplied.length} migration(s) this build does not know about (created_at: ${unknown})`;
  }

  private errorCode(error: unknown): string {
    return typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}

@Global()
@Module({
  providers: [DatabaseService, MigrationGuard],
  exports: [DatabaseService],
})
export class DatabaseModule {}
