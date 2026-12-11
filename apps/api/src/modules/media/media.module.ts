import { Module } from '@nestjs/common';
import { CloudinaryAdapter } from './cloudinary.adapter';
import { MediaStoragePort } from './media-storage.port';

/**
 * Media storage (Cloudinary). Boots fine without Cloudinary env: the adapter
 * then reports isConfigured() false and its methods throw MEDIA_NOT_CONFIGURED.
 * Relies on the global ConfigModule and LoggerModule.
 */
@Module({
  providers: [CloudinaryAdapter, { provide: MediaStoragePort, useExisting: CloudinaryAdapter }],
  exports: [MediaStoragePort],
})
export class MediaModule {}
