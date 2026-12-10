import { Global, Injectable, Module, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import type { DatabaseSchema } from './schema';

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

@Global()
@Module({
  providers: [DatabaseService],
  exports: [DatabaseService],
})
export class DatabaseModule {}
