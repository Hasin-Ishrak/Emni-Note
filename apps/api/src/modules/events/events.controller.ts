import { Controller, Get, Headers, type MessageEvent, Query, Sse } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { z } from 'zod';
import type { NotesAnnouncedEvent } from '@emni/shared';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AuthenticatedUser } from '../../common/auth.types';
import { EventsService } from './events.service';

const recentQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Sse('stream')
  stream(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('last-event-id') lastEventId?: string,
  ): Observable<MessageEvent> {
    return this.events.stream(user, lastEventId);
  }

  /** Global channel for every signed in role: new notes announced by the 10 minute cron. */
  @Sse('public')
  streamPublic(@CurrentUser() user: AuthenticatedUser): Observable<MessageEvent> {
    return this.events.streamPublic(user);
  }

  /** Recent announcements for the notification bell, newest first. */
  @Get('public/recent')
  recent(
    @Query(new ZodValidationPipe(recentQuerySchema)) query: { limit: number },
  ): Promise<Array<NotesAnnouncedEvent & { id: string }>> {
    return this.events.recentPublic(query.limit);
  }
}
