import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Logger } from 'pino';
import { AppError } from '../../common/errors';
import { LOGGER } from '../../common/logger';
import { sanitizeNoteHtml } from '../../common/sanitize';
import { delay } from './publish.utils';

const DEFAULT_SIMULATED_MS = 1_200;

/**
 * SWAP POINT: replace the sleep with a real delivery adapter (CMS, email,
 * social API, ...). The worker only depends on this method throwing on failure.
 */
@Injectable()
export class PublishService {
  private readonly simulatedMs: number;

  constructor(
    config: ConfigService,
    @Inject(LOGGER) private readonly logger: Logger,
  ) {
    const raw = Number(config.get<string>('PUBLISH_SIMULATED_MS') ?? DEFAULT_SIMULATED_MS);
    this.simulatedMs = Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_SIMULATED_MS;
  }

  async publish(note: { id: string; title: string; content: string }): Promise<void> {
    const sanitized = sanitizeNoteHtml(note.content);
    const text = sanitized
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!sanitized.trim() || !text) {
      throw new AppError('NOTE_CONTENT_INVALID', 'Note has no publishable content');
    }

    this.logger.info(
      { event: 'queue.job.progress', noteId: note.id, step: 'publish', simulatedMs: this.simulatedMs },
      'Simulated publish started',
    );
    await delay(this.simulatedMs);
  }
}
