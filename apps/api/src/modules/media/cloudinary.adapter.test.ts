import { describe, expect, it } from 'vitest';
import { CloudinaryAdapter, encodePublicId, folderOfPublicId } from './cloudinary.adapter';
import { FakeMediaStorage } from './fake-media-storage';

const config = { cloudName: 'demo', apiKey: 'key', apiSecret: 'secret', uploadPreset: 'preset' };

function resource(publicId: string, assetFolder?: string): Record<string, unknown> {
  return {
    public_id: publicId,
    format: 'png',
    bytes: 70,
    width: 1,
    height: 1,
    secure_url: `https://res.cloudinary.com/demo/image/upload/${publicId}.png`,
    created_at: '2026-12-11T10:00:00Z',
    ...(assetFolder === undefined ? {} : { asset_folder: assetFolder }),
  };
}

function recordingFetch(responses: Array<Record<string, unknown>>) {
  const calls: Array<{ url: string; method: string; body: string }> = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, method: String(init.method), body: String(init.body ?? '') });
    const next = responses.shift() ?? {};
    return new Response(JSON.stringify(next), { status: 200 });
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}

describe('CloudinaryAdapter.moveAsset', () => {
  it('moves the asset folder too on dynamic folder accounts', async () => {
    const { calls, fetchFn } = recordingFetch([
      resource('emni/notes/n1/a', 'emni/tmp'),
      resource('emni/notes/n1/a', 'emni/notes/n1'),
    ]);
    const adapter = CloudinaryAdapter.create({ config, fetchFn });
    const moved = await adapter.moveAsset('emni/tmp/a', 'emni/notes/n1/a');
    expect(calls).toHaveLength(2);
    expect(calls[0]?.url).toContain('/image/rename');
    expect(calls[1]?.url).toContain('/resources/image/upload/emni/notes/n1/a');
    expect(calls[1]?.method).toBe('POST');
    expect(calls[1]?.body).toBe('asset_folder=emni%2Fnotes%2Fn1');
    expect(moved.assetFolder).toBe('emni/notes/n1');
  });

  it('only renames on fixed folder accounts', async () => {
    const { calls, fetchFn } = recordingFetch([resource('emni/notes/n1/a')]);
    const adapter = CloudinaryAdapter.create({ config, fetchFn });
    const moved = await adapter.moveAsset('emni/tmp/a', 'emni/notes/n1/a');
    expect(calls).toHaveLength(1);
    expect(moved.publicId).toBe('emni/notes/n1/a');
    expect(moved.assetFolder).toBeUndefined();
  });

  it('reads the folder of a public id', () => {
    expect(folderOfPublicId('emni/notes/n1/a')).toBe('emni/notes/n1');
    expect(folderOfPublicId('a')).toBe('');
  });
});

describe('FakeMediaStorage dynamic folders', () => {
  it('moves the asset folder with the rename', async () => {
    const storage = new FakeMediaStorage();
    storage.put({ publicId: 'emni/tmp/a', assetFolder: 'emni/tmp' });
    const moved = await storage.moveAsset('emni/tmp/a', 'emni/notes/n1/a');
    expect(moved.assetFolder).toBe('emni/notes/n1');
  });
});

describe('CloudinaryAdapter public id safety', () => {
  it('encodes normal segments and keeps the slashes', () => {
    expect(encodePublicId('emni/tmp/a b')).toBe('emni/tmp/a%20b');
  });

  it('refuses dot and empty segments before any request is made', async () => {
    const { calls, fetchFn } = recordingFetch([resource('emni/notes/n1/a')]);
    const adapter = CloudinaryAdapter.create({ config, fetchFn });
    for (const bad of ['emni/tmp/../notes/n1/a', 'emni/tmp/./a', 'emni/tmp//a', '..']) {
      expect(() => encodePublicId(bad)).toThrow();
      await expect(adapter.getAsset(bad)).rejects.toMatchObject({ code: 'ATTACHMENT_UPLOAD_INCOMPLETE' });
      await expect(adapter.deleteAsset(bad)).rejects.toMatchObject({ code: 'ATTACHMENT_UPLOAD_INCOMPLETE' });
      await expect(adapter.moveAsset(bad, 'emni/notes/n1/a')).rejects.toMatchObject({
        code: 'ATTACHMENT_UPLOAD_INCOMPLETE',
      });
    }
    expect(calls).toHaveLength(0);
  });
});
