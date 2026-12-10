import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../audit/audit.module';
import { LikesController } from './likes.controller';
import { LikesService } from './likes.service';

@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [LikesController],
  providers: [LikesService],
})
export class LikesModule {}
