import { createHash, randomBytes, scrypt as deriveKey, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(deriveKey);
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export async function hashPassword(value: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = await scrypt(value, salt, 64) as Buffer;
  return `${salt}:${hash.toString('hex')}`;
}

export async function verifyPassword(value: string, stored?: string) {
  const [salt, hash] = stored?.split(':') ?? ['', ''];
  const valid = /^[a-f\d]{32}$/.test(salt) && /^[a-f\d]{128}$/.test(hash);
  const candidate = await scrypt(value, valid ? salt : 'open-paw-auth', 64) as Buffer;
  return timingSafeEqual(candidate, valid ? Buffer.from(hash, 'hex') : Buffer.alloc(64)) && valid;
}
