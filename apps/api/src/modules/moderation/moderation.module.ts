import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../audit/audit.module';
import { CacheModule } from '../cache/cache.module';
import { TrustModule } from '../trust/trust.module';
import { EventsModule } from '../events/events.module';
import { ModerationController } from './moderation.controller';
import { ModerationService } from './moderation.service';

@Module({
  imports: [DatabaseModule, AuditModule, CacheModule, TrustModule, EventsModule],
  controllers: [ModerationController],
  providers: [ModerationService],
})
export class ModerationModule {}
