import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { RedisModule } from '../../common/redis/redis.module';
import { AuditModule } from '../audit/audit.module';
import { QueueModule } from '../queue/queue.module';
import { AttachmentsModule } from '../attachments/attachments.module';
import { MediaModule } from '../media/media.module';
import { RecoverySchedulerService } from './recovery-scheduler.service';

@Module({
  imports: [DatabaseModule, RedisModule, AuditModule, QueueModule, AttachmentsModule, MediaModule],
  providers: [RecoverySchedulerService],
  exports: [RecoverySchedulerService],
})
export class SchedulerModule {}
