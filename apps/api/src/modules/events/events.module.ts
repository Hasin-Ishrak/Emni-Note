import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { RedisModule } from '../../common/redis/redis.module';
import { EventBusPort } from '../../common/ports';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';

@Module({
  imports: [DatabaseModule, RedisModule],
  controllers: [EventsController],
  providers: [EventsService, { provide: EventBusPort, useExisting: EventsService }],
  exports: [EventsService, EventBusPort],
})
export class EventsModule {}
