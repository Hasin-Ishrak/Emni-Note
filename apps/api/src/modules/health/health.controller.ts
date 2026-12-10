import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { DatabaseService } from '../../database/database.module';
import { RedisService } from '../../common/redis/redis.module';

interface CheckResult {
  status: 'up' | 'down';
  latencyMs: number | null;
  error?: string;
}

@Controller('health')
export class HealthController {
  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
  ) {}

  @Public()
  @Get()
  liveness(): { status: string; uptimeSeconds: number; timestamp: string } {
    return {
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('ready')
  async readiness(@Res({ passthrough: true }) response: Response) {
    const [db, redis] = await Promise.all([this.checkDatabase(), this.checkRedis()]);
    const healthy = db.status === 'up' && redis.status === 'up';
    response.status(healthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return {
      status: healthy ? 'ok' : 'degraded',
      checks: { database: db, redis },
      timestamp: new Date().toISOString(),
    };
  }

  private async checkDatabase(): Promise<CheckResult> {
    try {
      const latencyMs = await this.database.ping();
      return { status: 'up', latencyMs };
    } catch (error) {
      return {
        status: 'down',
        latencyMs: null,
        error: error instanceof Error ? error.message : 'unknown',
      };
    }
  }

  private async checkRedis(): Promise<CheckResult> {
    try {
      const latencyMs = await this.redis.ping();
      return { status: 'up', latencyMs };
    } catch (error) {
      return {
        status: 'down',
        latencyMs: null,
        error: error instanceof Error ? error.message : 'unknown',
      };
    }
  }
}
