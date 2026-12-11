import { createHash } from 'node:crypto';

export type SignableValue = string | number | boolean | null | undefined;

/** Params that Cloudinary never includes in the string to sign. */
const UNSIGNED_PARAMS = new Set(['file', 'cloud_name', 'resource_type', 'api_key', 'signature']);

/**
 * The string Cloudinary signs: params (minus file, cloud_name, resource_type,
 * api_key and empty values) sorted by key and joined as key=value with `&`.
 */
export function stringToSign(params: Record<string, SignableValue>): string {
  return Object.keys(params)
    .filter((key) => !UNSIGNED_PARAMS.has(key))
    .filter((key) => params[key] !== undefined && params[key] !== null && params[key] !== '')
    .sort()
    .map((key) => `${key}=${String(params[key])}`)
    .join('&');
}

/** Upload API signature: SHA1 hex of the string to sign followed by the API secret. */
export function signCloudinaryParams(params: Record<string, SignableValue>, apiSecret: string): string {
  return createHash('sha1').update(stringToSign(params) + apiSecret).digest('hex');
}
