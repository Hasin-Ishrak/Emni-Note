import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { RedisModule } from '../../common/redis/redis.module';
import { AuditModule } from '../audit/audit.module';
import { EventsModule } from '../events/events.module';
import { AnnounceController } from './announce.controller';
import { AnnounceService } from './announce.service';

@Module({
  imports: [DatabaseModule, RedisModule, AuditModule, EventsModule],
  controllers: [AnnounceController],
  providers: [AnnounceService],
  exports: [AnnounceService],
})
export class AnnounceModule {}
