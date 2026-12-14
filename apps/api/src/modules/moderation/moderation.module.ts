import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../audit/audit.module';
import { CacheModule } from '../cache/cache.module';
import { TrustModule } from '../trust/trust.module';
import { EventsModule } from '../events/events.module';
import { QueueModule } from '../queue/queue.module';
import { ModerationController } from './moderation.controller';
import { ModerationService } from './moderation.service';
import { BansService } from './bans.service';
import { ReviewClaimsService } from './review-claims.service';

@Module({
  imports: [DatabaseModule, AuditModule, CacheModule, TrustModule, EventsModule, QueueModule],
  controllers: [ModerationController],
  providers: [ModerationService, BansService, ReviewClaimsService],
})
export class ModerationModule {}
