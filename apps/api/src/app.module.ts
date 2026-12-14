import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { BullModule } from '@nestjs/bullmq';
import { LoggerModule } from './common/logger.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { AuthGuard } from './common/guards/auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { CsrfGuard } from './common/guards/csrf.guard';
import { BanGuard } from './common/guards/ban.guard';
import { TokenModule } from './common/security/token.module';
import { RedisModule } from './common/redis/redis.module';
import { DatabaseModule } from './database/database.module';
import { AuditModule } from './modules/audit/audit.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { NotesModule } from './modules/notes/notes.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { CommentsModule } from './modules/comments/comments.module';
import { LikesModule } from './modules/likes/likes.module';
import { SharesModule } from './modules/shares/shares.module';
import { CacheModule } from './modules/cache/cache.module';
import { EventsModule } from './modules/events/events.module';
import { QueueModule } from './modules/queue/queue.module';
import { PublishingModule } from './modules/publishing/publishing.module';
import { SchedulerModule } from './modules/scheduler/scheduler.module';
import { TrustModule } from './modules/trust/trust.module';
import { ModerationModule } from './modules/moderation/moderation.module';
import { MediaModule } from './modules/media/media.module';
import { AttachmentsModule } from './modules/attachments/attachments.module';
import { AnnounceModule } from './modules/announce/announce.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { validateEnv } from './common/config/env.validation';

function redisConnection(url: string): {
  host: string;
  port: number;
  password?: string;
  db: number;
  maxRetriesPerRequest: null;
} {
  const parsed = new URL(url);
  // Keep the db index from REDIS_URL (redis://host:port/1), so the queue lives beside the rest.
  const db = Number(parsed.pathname.replace('/', '') || 0);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    db: Number.isInteger(db) && db >= 0 ? db : 0,
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    maxRetriesPerRequest: null,
  };
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv,
    }),
    LoggerModule,
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 240 }]),
    ScheduleModule.forRoot(),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        prefix: 'emni',
        connection: redisConnection(config.getOrThrow<string>('REDIS_URL')),
      }),
    }),
    DatabaseModule,
    RedisModule,
    TokenModule,
    AuditModule,
    HealthModule,
    AuthModule,
    UsersModule,
    NotesModule,
    ReviewsModule,
    CommentsModule,
    LikesModule,
    SharesModule,
    CacheModule,
    EventsModule,
    QueueModule,
    PublishingModule,
    SchedulerModule,
    TrustModule,
    ModerationModule,
    MediaModule,
    AttachmentsModule,
    AnnounceModule,
    DashboardModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    // After the auth guard (it loads bannedAt): banned accounts may only read.
    { provide: APP_GUARD, useClass: BanGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
