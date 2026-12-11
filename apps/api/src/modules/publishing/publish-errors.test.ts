import { describe, expect, it } from 'vitest';
import { AppError } from '../../common/errors';
import { MediaError, mapCloudinaryError } from '../media/media-errors';
import {
  PublishStepError,
  PublishTimeoutError,
  classifyPublishError,
  retryDelayMs,
  withTimeout,
} from './publish-errors';

describe('classifyPublishError', () => {
  it('treats bad content and bad images as permanent', () => {
    expect(classifyPublishError(new AppError('NOTE_CONTENT_INVALID'))).toMatchObject({
      code: 'NOTE_CONTENT_INVALID',
      permanent: true,
    });
    for (const code of [
      'ATTACHMENT_TOO_LARGE',
      'ATTACHMENT_TYPE_NOT_ALLOWED',
      'ATTACHMENT_UPLOAD_INCOMPLETE',
      'MEDIA_NOT_CONFIGURED',
      'STORAGE_AUTH_FAILED',
    ] as const) {
      expect(classifyPublishError(new MediaError(code, { transient: false }))).toMatchObject({
        code,
        permanent: true,
      });
    }
  });

  it('retries storage outages, rate limits, and timeouts', () => {
    expect(classifyPublishError(mapCloudinaryError(503, {}))).toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      permanent: false,
    });
    expect(classifyPublishError(mapCloudinaryError(429, {}))).toMatchObject({
      code: 'STORAGE_RATE_LIMITED',
      permanent: false,
    });
    expect(classifyPublishError(new PublishTimeoutError(10))).toMatchObject({
      code: 'PUBLISH_TIMEOUT',
      permanent: false,
    });
  });

  it('maps HTTP answers from storage to the right retry decision', () => {
    expect(classifyPublishError(mapCloudinaryError(401, {})).permanent).toBe(true);
    expect(classifyPublishError(mapCloudinaryError(404, {})).code).toBe('ATTACHMENT_UPLOAD_INCOMPLETE');
    expect(classifyPublishError(mapCloudinaryError(0, undefined)).permanent).toBe(false);
  });

  it('keeps the failing image on step errors', () => {
    const failure = classifyPublishError(
      new PublishStepError('ATTACHMENT_TOO_LARGE', { attachment: { id: 'a1', name: 'holiday.png' } }),
    );
    expect(failure).toMatchObject({
      code: 'ATTACHMENT_TOO_LARGE',
      permanent: true,
      attachment: { id: 'a1', name: 'holiday.png' },
    });
    expect(
      classifyPublishError(new PublishStepError('STORAGE_UNAVAILABLE', { attachment: { id: 'a', name: 'x' } }))
        .permanent,
    ).toBe(false);
  });

  it('retries unknown and infrastructure errors', () => {
    expect(classifyPublishError(new Error('boom'))).toMatchObject({ code: 'JOB_FAILED', permanent: false });
    expect(classifyPublishError(new Error('connect ECONNREFUSED 127.0.0.1:5433'))).toMatchObject({
      code: 'DB_UNAVAILABLE',
      permanent: false,
    });
    expect(classifyPublishError('plain string')).toMatchObject({ code: 'JOB_FAILED', permanent: false });
  });
});

describe('retry helpers', () => {
  it('backs off exponentially', () => {
    expect(retryDelayMs(1, 5000)).toBe(5000);
    expect(retryDelayMs(2, 5000)).toBe(10000);
    expect(retryDelayMs(3, 5000)).toBe(20000);
  });

  it('times out slow work', async () => {
    await expect(withTimeout(new Promise(() => undefined), 10)).rejects.toBeInstanceOf(PublishTimeoutError);
    await expect(withTimeout(Promise.resolve(4), 50)).resolves.toBe(4);
  });
});
