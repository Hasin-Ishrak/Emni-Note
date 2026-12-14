import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QUEUE_NAME } from '@emni/shared';
import { DatabaseModule } from '../../database/database.module';
import { RedisModule } from '../../common/redis/redis.module';
import { NotesModule } from '../notes/notes.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [DatabaseModule, RedisModule, NotesModule, BullModule.registerQueue({ name: QUEUE_NAME })],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
