import { DomainError } from '../../../common/errors.js';
import { REFRESH_TOKEN_TTL_MS } from './auth.constants.js';
import { RefreshToken } from './refresh-token.js';

const NOW = new Date('2026-11-30T10:00:00.000Z');
const at = (ms: number) => new Date(NOW.getTime() + ms);
const USER_ID = 'user-1';

const issue = (familyId?: string) => RefreshToken.issue({ userId: USER_ID, tokenHash: 'h1', familyId }, NOW);

describe('RefreshToken', () => {
  it('a new login starts a new family and expires after the TTL', () => {
    const a = issue();
    const b = issue();
    expect(a.familyId).not.toBe(b.familyId);
    expect(a.toSnapshot().expiresAt).toEqual(at(REFRESH_TOKEN_TTL_MS));
  });

  it('is active until expiresAt (exclusive)', () => {
    const t = issue();
    expect(t.status(at(REFRESH_TOKEN_TTL_MS - 1))).toBe('active');
    expect(t.status(at(REFRESH_TOKEN_TTL_MS))).toBe('expired');
  });

  it('rotation marks the old token as rotated and keeps the family', () => {
    const old = issue();
    const next = RefreshToken.issue({ userId: USER_ID, tokenHash: 'h2', familyId: old.familyId }, at(1000));

    const rotated = old.rotate(next, at(1000));

    expect(rotated.status(at(1000))).toBe('rotated');
    expect(rotated.toSnapshot()).toMatchObject({ revokedAt: at(1000), replacedById: next.id });
    expect(next.status(at(1000))).toBe('active');
  });

  it('a rotated token stays "rotated" (reuse signal) even after it would have expired', () => {
    const old = issue();
    const next = RefreshToken.issue({ userId: USER_ID, tokenHash: 'h2', familyId: old.familyId }, NOW);
    const rotated = old.rotate(next, NOW);
    expect(rotated.status(at(REFRESH_TOKEN_TTL_MS + 1))).toBe('rotated');
  });

  it('cannot rotate a revoked, expired or already rotated token', () => {
    const next = (t: RefreshToken) =>
      RefreshToken.issue({ userId: USER_ID, tokenHash: 'h2', familyId: t.familyId }, NOW);

    const revoked = issue().revoke(NOW);
    expect(() => revoked.rotate(next(revoked), NOW)).toThrow(DomainError);

    const expired = issue();
    expect(() => expired.rotate(next(expired), at(REFRESH_TOKEN_TTL_MS))).toThrow(DomainError);

    const old = issue();
    const rotated = old.rotate(next(old), NOW);
    expect(() => rotated.rotate(next(rotated), NOW)).toThrow(DomainError);
  });

  it('cannot rotate into another family', () => {
    const old = issue();
    const foreign = issue();
    expect(() => old.rotate(foreign, NOW)).toThrow(DomainError);
  });

  it('revoke is idempotent and keeps the first revocation time', () => {
    const once = issue().revoke(at(1000));
    const twice = once.revoke(at(5000));
    expect(twice.status(at(5000))).toBe('revoked');
    expect(twice.toSnapshot().revokedAt).toEqual(at(1000));
  });
});
