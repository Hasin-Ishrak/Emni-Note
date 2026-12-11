import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../audit/audit.module';
import { CacheModule } from '../cache/cache.module';
import { EventsModule } from '../events/events.module';
import { TrustModule } from '../trust/trust.module';
import { ReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';
import { ReviewNoticeGuard } from './review-notice.guard';

@Module({
  imports: [DatabaseModule, AuditModule, CacheModule, EventsModule, TrustModule],
  controllers: [ReviewsController],
  providers: [ReviewsService, ReviewNoticeGuard],
})
export class ReviewsModule {}
