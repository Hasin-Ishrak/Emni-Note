import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Logger } from 'pino';
import { LOGGER } from '../../common/logger';
import { signCloudinaryParams, type SignableValue } from './cloudinary-signature';
import { MediaError, isMediaError, mapCloudinaryError, mapNetworkError } from './media-errors';
import {
  MediaStoragePort,
  type MediaAsset,
  type SignUploadInput,
  type SignedUpload,
} from './media-storage.port';

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  uploadPreset: string;
}

const API_BASE = 'https://api.cloudinary.com/v1_1';
const DEFAULT_TIMEOUT_MS = 10_000;
const LIST_PAGE_SIZE = 500;
const LIST_MAX_PAGES = 20;

/** Reads the four Cloudinary env values. Returns null unless all are present. */
export function readCloudinaryConfig(get: (key: string) => string | undefined): CloudinaryConfig | null {
  const cloudName = get('CLOUDINARY_CLOUD_NAME')?.trim();
  const apiKey = get('CLOUDINARY_API_KEY')?.trim();
  const apiSecret = get('CLOUDINARY_API_SECRET')?.trim();
  const uploadPreset = get('CLOUDINARY_UPLOAD_PRESET')?.trim();
  if (!cloudName || !apiKey || !apiSecret || !uploadPreset) return null;
  return { cloudName, apiKey, apiSecret, uploadPreset };
}

interface CloudinaryResource {
  public_id: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
  secure_url: string;
  created_at: string;
  /** Present only on accounts that use dynamic folders. */
  asset_folder?: string;
}

function toAsset(resource: CloudinaryResource): MediaAsset {
  return {
    publicId: resource.public_id,
    format: resource.format,
    bytes: resource.bytes,
    width: resource.width,
    height: resource.height,
    secureUrl: resource.secure_url,
    createdAt: new Date(resource.created_at),
    ...(typeof resource.asset_folder === 'string' ? { assetFolder: resource.asset_folder } : {}),
  };
}

/** Folder part of a public id: `emni/notes/abc/x` gives `emni/notes/abc`. */
export function folderOfPublicId(publicId: string): string {
  const index = publicId.lastIndexOf('/');
  return index === -1 ? '' : publicId.slice(0, index);
}

type FetchFn = typeof fetch;

/**
 * Cloudinary implementation of MediaStoragePort over the REST API (no SDK).
 * Upload API calls are signed; Admin API calls use basic auth. Secrets and
 * signatures are never logged.
 */
@Injectable()
export class CloudinaryAdapter extends MediaStoragePort {
  private readonly config: CloudinaryConfig | null;
  private readonly fetchFn: FetchFn;
  private readonly timeoutMs: number;
  private readonly logger?: Logger;

  constructor(
    @Optional() configService?: ConfigService,
    @Optional() @Inject(LOGGER) logger?: Logger,
  ) {
    super();
    this.config = configService
      ? readCloudinaryConfig((key) => configService.get<string>(key))
      : readCloudinaryConfig((key) => process.env[key]);
    this.logger = logger;
    this.fetchFn = fetch;
    this.timeoutMs = DEFAULT_TIMEOUT_MS;
  }

  /** Builds an adapter outside Nest (scripts, tests). */
  static create(options: {
    config: CloudinaryConfig | null;
    logger?: Logger;
    fetchFn?: FetchFn;
    timeoutMs?: number;
  }): CloudinaryAdapter {
    const adapter = new CloudinaryAdapter(undefined, options.logger);
    Object.assign(adapter, {
      config: options.config,
      fetchFn: options.fetchFn ?? fetch,
      timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    });
    return adapter;
  }

  isConfigured(): boolean {
    return this.config !== null;
  }

  signUpload(input: SignUploadInput): SignedUpload {
    const config = this.requireConfig();
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signCloudinaryParams(
      { folder: input.folder, timestamp, upload_preset: config.uploadPreset },
      config.apiSecret,
    );
    return {
      cloudName: config.cloudName,
      apiKey: config.apiKey,
      timestamp,
      signature,
      folder: input.folder,
      uploadPreset: config.uploadPreset,
    };
  }

  async getAsset(publicId: string): Promise<MediaAsset | null> {
    try {
      const resource = await this.admin<CloudinaryResource>(
        'GET',
        `resources/image/upload/${encodePublicId(publicId)}`,
        'media.get',
      );
      return toAsset(resource);
    } catch (error) {
      if (isMediaError(error) && error.status === 404) return null;
      throw error;
    }
  }

  async moveAsset(publicId: string, toPublicId: string): Promise<MediaAsset> {
    assertSafePublicId(publicId);
    assertSafePublicId(toPublicId);
    if (publicId === toPublicId) {
      const same = await this.getAsset(publicId);
      if (!same) throw new MediaError('ATTACHMENT_UPLOAD_INCOMPLETE', { detail: 'Asset not found', status: 404 });
      return same;
    }
    try {
      const resource = await this.upload<CloudinaryResource>(
        'rename',
        { from_public_id: publicId, to_public_id: toPublicId, overwrite: false, invalidate: true },
        'media.move',
      );
      return this.syncAssetFolder(toAsset(resource));
    } catch (error) {
      // A retried job may find the rename already done: the source is gone and
      // the target exists. Treat that as success.
      if (isMediaError(error) && error.status === 404) {
        const moved = await this.getAsset(toPublicId);
        if (moved) return this.syncAssetFolder(moved);
      }
      throw error;
    }
  }

  /**
   * Accounts with dynamic folders keep `asset_folder` apart from the public id, and a
   * rename leaves the asset in its old folder (checked against the live account: the
   * upload preset prefixes the public id with emni/tmp, the rename keeps asset_folder
   * emni/tmp). Move the asset folder too so the Media Library matches the public id.
   * Fixed folder accounts return no asset_folder and need nothing.
   */
  private async syncAssetFolder(asset: MediaAsset): Promise<MediaAsset> {
    if (asset.assetFolder === undefined) return asset;
    const target = folderOfPublicId(asset.publicId);
    if (asset.assetFolder === target) return asset;
    const resource = await this.admin<CloudinaryResource>(
      'POST',
      `resources/image/upload/${encodePublicId(asset.publicId)}`,
      'media.move_folder',
      new URLSearchParams({ asset_folder: target }),
    );
    return toAsset(resource);
  }

  async deleteAsset(publicId: string): Promise<void> {
    assertSafePublicId(publicId);
    const result = await this.upload<{ result?: string }>(
      'destroy',
      { public_id: publicId, invalidate: true },
      'media.delete',
    );
    if (result.result && result.result !== 'ok' && result.result !== 'not found') {
      throw new MediaError('STORAGE_UNAVAILABLE', { detail: `Delete returned ${result.result}` });
    }
  }

  async listOlderThan(prefix: string, olderThan: Date): Promise<MediaAsset[]> {
    const found: MediaAsset[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < LIST_MAX_PAGES; page += 1) {
      const query = new URLSearchParams({ prefix, max_results: String(LIST_PAGE_SIZE) });
      if (cursor) query.set('next_cursor', cursor);
      const body = await this.admin<{ resources?: CloudinaryResource[]; next_cursor?: string }>(
        'GET',
        `resources/image/upload?${query.toString()}`,
        'media.list',
      );
      for (const resource of body.resources ?? []) {
        const asset = toAsset(resource);
        if (asset.createdAt.getTime() < olderThan.getTime()) found.push(asset);
      }
      cursor = body.next_cursor;
      if (!cursor) break;
    }
    return found;
  }

  async ping(): Promise<void> {
    await this.admin<unknown>('GET', 'ping', 'media.ping');
  }

  private requireConfig(): CloudinaryConfig {
    if (!this.config) throw new MediaError('MEDIA_NOT_CONFIGURED', { transient: false });
    return this.config;
  }

  /** Admin API call with basic auth. */
  private async admin<T>(
    method: 'GET' | 'DELETE' | 'POST',
    path: string,
    op: string,
    form?: URLSearchParams,
  ): Promise<T> {
    const config = this.requireConfig();
    const auth = Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString('base64');
    const headers: Record<string, string> = { Authorization: `Basic ${auth}` };
    if (form) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    return this.request<T>(
      `${API_BASE}/${config.cloudName}/${path}`,
      { method, headers, ...(form ? { body: form.toString() } : {}) },
      op,
    );
  }

  /** Signed Upload API call (rename, destroy). */
  private async upload<T>(action: string, params: Record<string, SignableValue>, op: string): Promise<T> {
    const config = this.requireConfig();
    const timestamp = Math.floor(Date.now() / 1000);
    const signed: Record<string, SignableValue> = { ...params, timestamp };
    const form = new URLSearchParams();
    for (const [key, value] of Object.entries(signed)) {
      if (value !== undefined && value !== null && value !== '') form.set(key, String(value));
    }
    form.set('api_key', config.apiKey);
    form.set('signature', signCloudinaryParams(signed, config.apiSecret));
    return this.request<T>(
      `${API_BASE}/${config.cloudName}/image/${action}`,
      { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() },
      op,
    );
  }

  private async request<T>(url: string, init: RequestInit, op: string): Promise<T> {
    const started = Date.now();
    let response: Response;
    try {
      response = await this.fetchFn(url, { ...init, signal: AbortSignal.timeout(this.timeoutMs) });
    } catch (error) {
      const mapped = mapNetworkError(error);
      this.logger?.warn(
        { event: 'media.request.failed', op, code: mapped.code, detail: mapped.detail, ms: Date.now() - started },
        'Cloudinary request failed',
      );
      throw mapped;
    }

    const text = await response.text().catch(() => '');
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      // Keep the raw text; mapCloudinaryError only uses it as a hint.
    }

    if (!response.ok) {
      const mapped = mapCloudinaryError(response.status, body);
      const log = response.status === 404 ? this.logger?.debug.bind(this.logger) : this.logger?.warn.bind(this.logger);
      log?.(
        { event: 'media.request.failed', op, status: response.status, code: mapped.code, detail: mapped.detail, ms: Date.now() - started },
        'Cloudinary request failed',
      );
      throw mapped;
    }

    this.logger?.debug({ event: 'media.request.ok', op, status: response.status, ms: Date.now() - started }, 'Cloudinary request ok');
    return body as T;
  }
}

/**
 * Refuses public ids with empty, "." or ".." segments. Such an id would escape its
 * folder once it is placed in an Admin API URL path (URL normalisation resolves the
 * dot segments) or name an asset other than the one that was checked.
 */
export function assertSafePublicId(publicId: string): void {
  const segments = publicId.split('/');
  if (publicId.length === 0 || segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new MediaError('ATTACHMENT_UPLOAD_INCOMPLETE', {
      transient: false,
      status: 400,
      detail: 'Image id is not valid',
    });
  }
}

/** Encodes each path segment of a public id but keeps the folder slashes. */
export function encodePublicId(publicId: string): string {
  assertSafePublicId(publicId);
  return publicId.split('/').map(encodeURIComponent).join('/');
}
