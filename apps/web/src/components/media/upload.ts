import { mapUploadHttpError } from './media-errors';

/** What /media/sign returns. */
export interface UploadSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number | string;
  signature: string;
  folder: string;
  uploadPreset: string;
}

/** A finished direct upload, ready to register with POST /notes/:id/attachments. */
export interface UploadedImage {
  publicId: string;
  secureUrl: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
  originalName: string;
}

/** Thrown for a failed or stopped upload; `code` feeds describeMediaError. */
export class UploadFailure extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'UploadFailure';
  }
}

/** The error code carried by any thrown value, or a calm default. */
export function codeFromError(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code) return code;
  }
  return 'ATTACHMENT_UPLOAD_INCOMPLETE';
}

/**
 * Sends one file straight to Cloudinary with a signed request. Reports
 * progress in whole percent; `register` receives the request so it can be
 * aborted (an abort rejects with code ABORTED).
 */
export function uploadToCloudinary(
  file: File,
  signature: UploadSignature,
  onProgress: (percent: number) => void,
  register: (xhr: XMLHttpRequest) => void,
): Promise<UploadedImage> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    register(xhr);
    xhr.open(
      'POST',
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(signature.cloudName)}/image/upload`,
    );
    xhr.responseType = 'json';

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      const body = (xhr.response ?? {}) as Record<string, unknown>;
      if (xhr.status >= 200 && xhr.status < 300 && typeof body.public_id === 'string') {
        resolve({
          publicId: body.public_id,
          secureUrl: String(body.secure_url ?? ''),
          format: String(body.format ?? ''),
          bytes: Number(body.bytes ?? file.size),
          width: Number(body.width ?? 0),
          height: Number(body.height ?? 0),
          originalName: file.name,
        });
        return;
      }
      const message =
        body.error && typeof body.error === 'object'
          ? String((body.error as { message?: unknown }).message ?? '')
          : '';
      reject(new UploadFailure(mapUploadHttpError(xhr.status, message)));
    };
    xhr.onerror = () => reject(new UploadFailure(mapUploadHttpError(0)));
    xhr.ontimeout = () => reject(new UploadFailure('STORAGE_UNAVAILABLE'));
    xhr.onabort = () => reject(new UploadFailure('ABORTED'));

    const form = new FormData();
    form.append('file', file);
    form.append('api_key', signature.apiKey);
    form.append('timestamp', String(signature.timestamp));
    form.append('signature', signature.signature);
    form.append('folder', signature.folder);
    form.append('upload_preset', signature.uploadPreset);
    xhr.send(form);
  });
}
