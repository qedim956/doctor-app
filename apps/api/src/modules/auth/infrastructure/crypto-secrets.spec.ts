import { readAuthConfig } from './auth.config.js';
import { CryptoSecrets } from './crypto-secrets.js';

const secrets = new CryptoSecrets('pepper-that-is-at-least-32-characters-long');

describe('CryptoSecrets', () => {
  it('refresh tokens are 256-bit base64url and unique', () => {
    const a = secrets.newRefreshToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(secrets.newRefreshToken()).not.toBe(a);
  });

  it('hashes refresh tokens deterministically to 64 hex chars', () => {
    const t = secrets.newRefreshToken();
    expect(secrets.hashRefreshToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(secrets.hashRefreshToken(t)).toBe(secrets.hashRefreshToken(t));
  });

  it('reset codes are exactly 6 digits, leading zeros kept', () => {
    for (let i = 0; i < 200; i++) expect(secrets.newResetCode()).toMatch(/^\d{6}$/);
  });

  it('reset code hash depends on the user and on the pepper', () => {
    const h = secrets.hashResetCode('user-1', '012345');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(secrets.hashResetCode('user-2', '012345')).not.toBe(h);
    expect(new CryptoSecrets('another-pepper-at-least-32-characters!!').hashResetCode('user-1', '012345')).not.toBe(h);
  });

  it('temporary passwords are 12 unambiguous characters', () => {
    for (let i = 0; i < 100; i++) {
      const p = secrets.newTemporaryPassword();
      expect(p).toHaveLength(12);
      expect(p).not.toMatch(/[0O1lI]/);
    }
  });
});

describe('readAuthConfig', () => {
  const ok = 'x'.repeat(32);

  it('reads both secrets', () => {
    expect(readAuthConfig({ JWT_SECRET: ok, RESET_CODE_PEPPER: ok })).toEqual({
      jwtSecret: ok,
      resetCodePepper: ok,
    });
  });

  it.each([
    [{ RESET_CODE_PEPPER: ok }, /JWT_SECRET/],
    [{ JWT_SECRET: 'short', RESET_CODE_PEPPER: ok }, /JWT_SECRET/],
    [{ JWT_SECRET: ok }, /RESET_CODE_PEPPER/],
  ])('fails fast on a missing or short secret (%#)', (env, message) => {
    expect(() => readAuthConfig(env)).toThrow(message);
  });
});
