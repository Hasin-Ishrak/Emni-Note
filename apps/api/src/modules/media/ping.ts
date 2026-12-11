/**
 * Checks the Cloudinary credentials in the repo root .env.
 * Run: pnpm --filter @emni/api exec tsx src/modules/media/ping.ts
 * Prints only a status line or an error code, never key values.
 */
import 'reflect-metadata';
import { config } from 'dotenv';
import { CloudinaryAdapter, readCloudinaryConfig } from './cloudinary.adapter';
import { isMediaError } from './media-errors';

config({ path: '../../.env' });
config();

async function main(): Promise<void> {
  const adapter = CloudinaryAdapter.create({ config: readCloudinaryConfig((key) => process.env[key]) });
  if (!adapter.isConfigured()) {
    console.log('MEDIA_NOT_CONFIGURED');
    process.exitCode = 1;
    return;
  }
  try {
    await adapter.ping();
    console.log('Cloudinary connection works');
  } catch (error) {
    console.log(isMediaError(error) ? error.code : 'STORAGE_UNAVAILABLE');
    process.exitCode = 1;
  }
}

void main();
