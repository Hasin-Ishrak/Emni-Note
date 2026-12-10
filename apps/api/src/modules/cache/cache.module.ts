import { Module } from '@nestjs/common';
import { RedisModule } from '../../common/redis/redis.module';
import { NoteCachePort } from '../../common/ports';
import { NoteCacheService } from './note-cache.service';

@Module({
  imports: [RedisModule],
  providers: [
    NoteCacheService,
    { provide: NoteCachePort, useExisting: NoteCacheService },
  ],
  exports: [NoteCacheService, NoteCachePort],
})
export class CacheModule {}
