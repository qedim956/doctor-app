import { describe, expect, it } from 'vitest';
import {
  changePasswordSchema,
  emailSchema,
  loginSchema,
  newPasswordSchema,
  resetPasswordSchema,
} from './auth.schema.js';

describe('emailSchema', () => {
  it('trims and lowercases', () => {
    expect(emailSchema.parse('  Aysel@Mail.AZ ')).toBe('aysel@mail.az');
  });

  it.each(['', 'aysel', 'aysel@', '@mail.az', 'a b@mail.az'])('rejects %j', (email) => {
    expect(emailSchema.safeParse(email).success).toBe(false);
  });
});

describe('newPasswordSchema', () => {
  it.each(['12345678', 'uzun bir parol cümləsi', 'x'.repeat(128)])('accepts length %#', (p) => {
    expect(newPasswordSchema.safeParse(p).success).toBe(true);
  });

  it.each(['', '1234567', 'x'.repeat(129)])('rejects length %#', (p) => {
    expect(newPasswordSchema.safeParse(p).success).toBe(false);
  });
});

describe('loginSchema', () => {
  it('accepts a short legacy password (policy is only for new passwords)', () => {
    expect(loginSchema.safeParse({ email: 'a@b.az', password: 'abc' }).success).toBe(true);
  });

  it('rejects an empty password', () => {
    expect(loginSchema.safeParse({ email: 'a@b.az', password: '' }).success).toBe(false);
  });
});

describe('changePasswordSchema', () => {
  it('rejects a new password equal to the current one', () => {
    const r = changePasswordSchema.safeParse({ currentPassword: 'köhnəparol1', newPassword: 'köhnəparol1' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['newPassword']);
  });

  it('accepts a different, valid new password', () => {
    expect(
      changePasswordSchema.safeParse({ currentPassword: 'TempPass12', newPassword: 'yeni-parol-2026' }).success,
    ).toBe(true);
  });
});

describe('resetPasswordSchema', () => {
  const base = { email: 'a@b.az', newPassword: 'yeni-parol-2026' };

  it('accepts a 6-digit code (trimmed)', () => {
    expect(resetPasswordSchema.safeParse({ ...base, code: ' 012345 ' }).success).toBe(true);
  });

  it.each(['12345', '1234567', '12a456', ''])('rejects code %j', (code) => {
    expect(resetPasswordSchema.safeParse({ ...base, code }).success).toBe(false);
  });
});
