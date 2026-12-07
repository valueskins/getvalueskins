import { createHash } from 'node:crypto';
import { decryptFromBase64, encryptToBase64 } from '../crypto/aesGcm.js';
import type { Env } from '../env/index.js';

export type ShippingKeyEnv = Pick<Env, 'SHIPPING_ADDRESS_ENCRYPTION_KEY'>;

/** The 32 byte key, or null when none is configured. Nothing is ever encrypted without one. */
export function shippingKey(env: ShippingKeyEnv): Buffer | null {
  const secret = env.SHIPPING_ADDRESS_ENCRYPTION_KEY;
  if (secret.trim() === '') return null;
  return createHash('sha256').update(secret).digest();
}

export const encryptAddressField = (value: string, key: Buffer): string =>
  encryptToBase64(value, key);

export const decryptAddressField = (value: string, key: Buffer): string =>
  decryptFromBase64(value, key);
