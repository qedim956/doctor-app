import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import { RESET_CODE_LENGTH } from '@clinic/domain';
import type { Secrets } from '../application/ports.js';

// No 0/O, 1/l/I: the temporary password is read aloud or copied from a screen.
const TEMP_PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const TEMP_PASSWORD_LENGTH = 12;

export class CryptoSecrets implements Secrets {
  /** `pepper` is a server-side secret: a leaked DB alone can't brute-force 6-digit codes. */
  constructor(private readonly pepper: string) {}

  newRefreshToken(): string {
    return randomBytes(32).toString('base64url'); // 256 bits
  }

  /** High-entropy token → a plain fast hash is enough (no salt/slow KDF needed). */
  hashRefreshToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  newResetCode(): string {
    return String(randomInt(0, 10 ** RESET_CODE_LENGTH)).padStart(RESET_CODE_LENGTH, '0');
  }

  hashResetCode(userId: string, code: string): string {
    return createHmac('sha256', this.pepper).update(`${userId}:${code}`).digest('hex');
  }

  newTemporaryPassword(): string {
    let out = '';
    for (let i = 0; i < TEMP_PASSWORD_LENGTH; i++) {
      out += TEMP_PASSWORD_ALPHABET[randomInt(0, TEMP_PASSWORD_ALPHABET.length)];
    }
    return out;
  }
}
