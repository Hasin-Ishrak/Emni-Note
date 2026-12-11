import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { signCloudinaryParams, stringToSign } from './cloudinary-signature';
import { CloudinaryAdapter } from './cloudinary.adapter';

describe('Cloudinary signature', () => {
  it('matches the example in the Cloudinary authentication docs', () => {
    const params = {
      eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
      public_id: 'sample_image',
      timestamp: 1315060510,
    };
    expect(stringToSign(params)).toBe(
      'eager=w_400,h_300,c_pad|w_260,h_200,c_crop&public_id=sample_image&timestamp=1315060510',
    );
    expect(signCloudinaryParams(params, 'abcd')).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });

  it('sorts keys, drops unsigned and empty params, then SHA1s with the secret', () => {
    const params = {
      upload_preset: 'emni_notes',
      timestamp: 1765432100,
      folder: 'emni/tmp',
      api_key: '123',
      file: 'data',
      cloud_name: 'demo',
      resource_type: 'image',
      context: '',
    };
    const expectedString = 'folder=emni/tmp&timestamp=1765432100&upload_preset=emni_notes';
    const expected = createHash('sha1').update(`${expectedString}test-secret`).digest('hex');
    expect(stringToSign(params)).toBe(expectedString);
    expect(signCloudinaryParams(params, 'test-secret')).toBe(expected);
  });

  it('signUpload signs folder, timestamp and upload preset', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T00:00:00.000Z'));
    try {
      const adapter = CloudinaryAdapter.create({
        config: { cloudName: 'demo', apiKey: 'key', apiSecret: 'secret', uploadPreset: 'emni_notes' },
      });
      const signed = adapter.signUpload({ folder: 'emni/tmp' });
      const timestamp = Math.floor(Date.parse('2026-12-11T00:00:00.000Z') / 1000);
      const expected = createHash('sha1')
        .update(`folder=emni/tmp&timestamp=${timestamp}&upload_preset=emni_notessecret`)
        .digest('hex');
      expect(signed).toEqual({
        cloudName: 'demo',
        apiKey: 'key',
        timestamp,
        signature: expected,
        folder: 'emni/tmp',
        uploadPreset: 'emni_notes',
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
