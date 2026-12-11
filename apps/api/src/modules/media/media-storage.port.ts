export interface SignUploadInput {
  folder: string;
}

/** Everything the browser needs for a signed direct upload to Cloudinary. */
export interface SignedUpload {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  uploadPreset: string;
}

export interface MediaAsset {
  publicId: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
  secureUrl: string;
  createdAt: Date;
  /** Media Library folder on accounts with dynamic folders; absent on fixed folder accounts. */
  assetFolder?: string;
}

/**
 * Media storage port. The Cloudinary adapter implements it; tests use
 * FakeMediaStorage. Every method except isConfigured throws a MediaError
 * (MEDIA_NOT_CONFIGURED when credentials are missing).
 */
export abstract class MediaStoragePort {
  abstract isConfigured(): boolean;
  abstract signUpload(input: SignUploadInput): SignedUpload;
  /** Returns null when the asset does not exist. */
  abstract getAsset(publicId: string): Promise<MediaAsset | null>;
  /** Renames an asset (public id) and returns the asset at its new id. */
  abstract moveAsset(publicId: string, toPublicId: string): Promise<MediaAsset>;
  /** Deletes an asset. Deleting a missing asset is not an error. */
  abstract deleteAsset(publicId: string): Promise<void>;
  /** Lists assets whose public id starts with `prefix` and were created before `olderThan`. */
  abstract listOlderThan(prefix: string, olderThan: Date): Promise<MediaAsset[]>;
  /** Checks credentials and reachability (Admin API ping). */
  abstract ping(): Promise<void>;
}
