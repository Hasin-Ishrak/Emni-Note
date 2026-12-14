import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { HealthController } from './health.controller';
import { RuntimeMonitor } from './runtime-monitor.service';

@Module({
  imports: [MediaModule],
  controllers: [HealthController],
  providers: [RuntimeMonitor],
  exports: [RuntimeMonitor],
})
export class HealthModule {}
