import { describe, expect, it } from 'vitest';
import { MediaError, mapCloudinaryError, mapNetworkError, safeDetail } from './media-errors';

const err = (message: string) => ({ error: { message } });

describe('mapCloudinaryError', () => {
  it.each([
    [401, err('Invalid credentials'), 'STORAGE_AUTH_FAILED', false],
    [403, err('Forbidden'), 'STORAGE_AUTH_FAILED', false],
    [404, err('Resource not found - emni/tmp/x'), 'ATTACHMENT_UPLOAD_INCOMPLETE', false],
    [420, err('Rate Limit Exceeded'), 'STORAGE_RATE_LIMITED', true],
    [429, err('Too many requests'), 'STORAGE_RATE_LIMITED', true],
    [500, err('Internal error'), 'STORAGE_UNAVAILABLE', true],
    [502, 'Bad gateway', 'STORAGE_UNAVAILABLE', true],
    [503, {}, 'STORAGE_UNAVAILABLE', true],
    [0, undefined, 'STORAGE_UNAVAILABLE', true],
    [400, err('Invalid image file'), 'ATTACHMENT_TYPE_NOT_ALLOWED', false],
    [400, err('Image file format bmp not allowed'), 'ATTACHMENT_TYPE_NOT_ALLOWED', false],
    [400, err('File size too large. Got 9000000. Maximum is 5242880.'), 'ATTACHMENT_TOO_LARGE', false],
    [413, {}, 'ATTACHMENT_TOO_LARGE', false],
    [400, err('Missing required parameter'), 'ATTACHMENT_UPLOAD_INCOMPLETE', false],
  ] as const)('%i %j maps to %s (transient %s)', (status, body, code, transient) => {
    const mapped = mapCloudinaryError(status, body);
    expect(mapped).toBeInstanceOf(MediaError);
    expect(mapped.code).toBe(code);
    expect(mapped.transient).toBe(transient);
  });

  it('never keeps signatures or keys in the detail', () => {
    const signatureError = mapCloudinaryError(
      401,
      err("Invalid Signature 0123456789abcdef0123456789abcdef01234567. String to sign - 'timestamp=1'."),
    );
    expect(signatureError.detail).toBe('Invalid signature');
    expect(safeDetail('Unknown API key 123456789012345')).toBe('Unknown API key [redacted]');
    expect(safeDetail('bad api_key=abc123&x')).toBe('bad api_key=[redacted]&x');
  });
});

describe('mapNetworkError', () => {
  it('maps timeouts and network failures to transient STORAGE_UNAVAILABLE', () => {
    const timeout = new DOMException('The operation timed out', 'TimeoutError');
    expect(mapNetworkError(timeout)).toMatchObject({ code: 'STORAGE_UNAVAILABLE', transient: true, detail: 'Request timed out' });
    expect(mapNetworkError(new TypeError('fetch failed'))).toMatchObject({ code: 'STORAGE_UNAVAILABLE', transient: true });
  });

  it('passes MediaErrors through', () => {
    const original = new MediaError('STORAGE_AUTH_FAILED');
    expect(mapNetworkError(original)).toBe(original);
  });
});
