import { describe, expect, it } from 'vitest';
import { FakeMediaStorage } from './fake-media-storage';
import { MediaError } from './media-errors';

describe('FakeMediaStorage', () => {
  it('moves, lists and deletes assets in memory', async () => {
    const storage = new FakeMediaStorage();
    storage.put({ publicId: 'emni/tmp/a', createdAt: new Date('2026-01-01') });
    storage.put({ publicId: 'emni/tmp/b' });

    const old = await storage.listOlderThan('emni/tmp', new Date('2026-06-01'));
    expect(old.map((asset) => asset.publicId)).toEqual(['emni/tmp/a']);

    const moved = await storage.moveAsset('emni/tmp/b', 'emni/notes/n1/b');
    expect(moved.publicId).toBe('emni/notes/n1/b');
    expect(await storage.getAsset('emni/tmp/b')).toBeNull();
    // A retried move after success is idempotent.
    expect((await storage.moveAsset('emni/tmp/b', 'emni/notes/n1/b')).publicId).toBe('emni/notes/n1/b');

    await storage.deleteAsset('emni/tmp/a');
    expect(storage.assets.has('emni/tmp/a')).toBe(false);
  });

  it('throws queued failures and MEDIA_NOT_CONFIGURED', async () => {
    const storage = new FakeMediaStorage();
    storage.failNext('getAsset', new MediaError('STORAGE_RATE_LIMITED'));
    await expect(storage.getAsset('x')).rejects.toMatchObject({ code: 'STORAGE_RATE_LIMITED', transient: true });

    storage.setConfigured(false);
    expect(() => storage.signUpload({ folder: 'emni/tmp' })).toThrow(MediaError);
  });
});
