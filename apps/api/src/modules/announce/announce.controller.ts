import { Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type { NotesAnnouncedEvent } from '@emni/shared';
import { Roles } from '../../common/decorators/roles.decorator';
import { AnnounceService } from './announce.service';

@Controller('moderation')
export class AnnounceController {
  constructor(private readonly announcer: AnnounceService) {}

  /** Admin only: run the announce step now instead of waiting for the 10 minute cron. */
  @Post('announce-now')
  @Roles('ADMIN')
  @HttpCode(HttpStatus.OK)
  async announceNow(): Promise<{ announced: NotesAnnouncedEvent | null }> {
    return { announced: await this.announcer.announce() };
  }
}
