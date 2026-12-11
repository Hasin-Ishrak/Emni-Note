import { MediaError } from './media-errors';
import {
  MediaStoragePort,
  type MediaAsset,
  type SignUploadInput,
  type SignedUpload,
} from './media-storage.port';

/**
 * In memory MediaStoragePort for tests. Seed assets with `put`, make the next
 * call of a method fail with `failNext`, and inspect `calls`.
 */
export class FakeMediaStorage extends MediaStoragePort {
  readonly assets = new Map<string, MediaAsset>();
  readonly calls: Array<{ method: string; args: unknown[] }> = [];
  private readonly failures = new Map<string, MediaError[]>();

  constructor(private configured = true) {
    super();
  }

  setConfigured(configured: boolean): void {
    this.configured = configured;
  }

  put(asset: Partial<MediaAsset> & { publicId: string }): MediaAsset {
    const full: MediaAsset = {
      format: 'png',
      bytes: 1024,
      width: 100,
      height: 100,
      secureUrl: `https://res.cloudinary.test/fake/image/upload/${asset.publicId}.${asset.format ?? 'png'}`,
      createdAt: new Date(),
      ...asset,
    };
    this.assets.set(full.publicId, full);
    return full;
  }

  /** Queues an error thrown by the next call of `method`. */
  failNext(method: 'signUpload' | 'getAsset' | 'moveAsset' | 'deleteAsset' | 'listOlderThan' | 'ping', error: MediaError): void {
    const queue = this.failures.get(method) ?? [];
    queue.push(error);
    this.failures.set(method, queue);
  }

  isConfigured(): boolean {
    return this.configured;
  }

  signUpload(input: SignUploadInput): SignedUpload {
    this.enter('signUpload', [input]);
    return {
      cloudName: 'fake-cloud',
      apiKey: 'fake-key',
      timestamp: Math.floor(Date.now() / 1000),
      signature: 'fake-signature',
      folder: input.folder,
      uploadPreset: 'fake-preset',
    };
  }

  async getAsset(publicId: string): Promise<MediaAsset | null> {
    this.enter('getAsset', [publicId]);
    return this.assets.get(publicId) ?? null;
  }

  async moveAsset(publicId: string, toPublicId: string): Promise<MediaAsset> {
    this.enter('moveAsset', [publicId, toPublicId]);
    const asset = this.assets.get(publicId);
    if (!asset) {
      const moved = this.assets.get(toPublicId);
      if (moved) return moved;
      throw new MediaError('ATTACHMENT_UPLOAD_INCOMPLETE', { detail: 'Asset not found', status: 404 });
    }
    this.assets.delete(publicId);
    const next: MediaAsset = {
      ...asset,
      publicId: toPublicId,
      secureUrl: asset.secureUrl.replace(publicId, toPublicId),
      // Dynamic folder accounts: the real adapter moves the asset folder with the rename.
      ...(asset.assetFolder !== undefined
        ? { assetFolder: toPublicId.includes('/') ? toPublicId.slice(0, toPublicId.lastIndexOf('/')) : '' }
        : {}),
    };
    this.assets.set(toPublicId, next);
    return next;
  }

  async deleteAsset(publicId: string): Promise<void> {
    this.enter('deleteAsset', [publicId]);
    this.assets.delete(publicId);
  }

  async listOlderThan(prefix: string, olderThan: Date): Promise<MediaAsset[]> {
    this.enter('listOlderThan', [prefix, olderThan]);
    return [...this.assets.values()].filter(
      (asset) => asset.publicId.startsWith(prefix) && asset.createdAt.getTime() < olderThan.getTime(),
    );
  }

  async ping(): Promise<void> {
    this.enter('ping', []);
  }

  private enter(method: string, args: unknown[]): void {
    this.calls.push({ method, args });
    if (!this.configured) throw new MediaError('MEDIA_NOT_CONFIGURED', { transient: false });
    const failure = this.failures.get(method)?.shift();
    if (failure) throw failure;
  }
}
