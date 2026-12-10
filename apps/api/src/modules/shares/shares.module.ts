import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../audit/audit.module';
import { SharesController } from './shares.controller';
import { SharesService } from './shares.service';

@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [SharesController],
  providers: [SharesService],
})
export class SharesModule {}
