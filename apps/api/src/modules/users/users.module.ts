import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../audit/audit.module';
import { TrustModule } from '../trust/trust.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [DatabaseModule, AuditModule, TrustModule],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
