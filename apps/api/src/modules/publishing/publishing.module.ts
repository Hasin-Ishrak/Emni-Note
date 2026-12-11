import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUE_NAME } from '@emni/shared';
import { DatabaseModule } from '../../database/database.module';
import { RedisModule } from '../../common/redis/redis.module';
import { AuditModule } from '../audit/audit.module';
import { CacheModule } from '../cache/cache.module';
import { EventsModule } from '../events/events.module';
import { AttachmentsModule } from '../attachments/attachments.module';
import { QueueModule } from '../queue/queue.module';
import { PublishProcessor } from './publish.processor';
import { PublishService } from './publish.service';

@Module({
  imports: [
    DatabaseModule,
    RedisModule,
    AuditModule,
    CacheModule,
    EventsModule,
    AttachmentsModule,
    QueueModule,
    BullModule.registerQueue({ name: QUEUE_NAME }),
  ],
  providers: [PublishService, PublishProcessor],
  exports: [PublishService],
})
export class PublishingModule {}
