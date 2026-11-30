import { DomainError } from '../../../common/errors.js';
import { RESET_CODE_MAX_ATTEMPTS, RESET_CODE_TTL_MS } from './auth.constants.js';
import { PasswordResetCode } from './password-reset-code.js';

const NOW = new Date('2026-11-30T10:00:00.000Z');
const at = (ms: number) => new Date(NOW.getTime() + ms);
const issue = () => PasswordResetCode.issue({ userId: 'user-1', codeHash: 'code-hash' }, NOW);

describe('PasswordResetCode', () => {
  it('is usable until it expires (exclusive)', () => {
    const c = issue();
    expect(c.status(NOW)).toBe('usable');
    expect(c.status(at(RESET_CODE_TTL_MS - 1))).toBe('usable');
    expect(c.status(at(RESET_CODE_TTL_MS))).toBe('expired');
  });

  it(`locks after ${RESET_CODE_MAX_ATTEMPTS} failed attempts`, () => {
    let c = issue();
    for (let i = 0; i < RESET_CODE_MAX_ATTEMPTS - 1; i++) c = c.withFailedAttempt();
    expect(c.status(NOW)).toBe('usable');
    expect(c.withFailedAttempt().status(NOW)).toBe('locked');
  });

  it('can be used once', () => {
    const used = issue().markUsed(at(1000));
    expect(used.status(at(1000))).toBe('used');
    expect(() => used.markUsed(at(2000))).toThrow(DomainError);
  });

  it('cannot be used when expired or locked', () => {
    expect(() => issue().markUsed(at(RESET_CODE_TTL_MS))).toThrow(DomainError);

    let locked = issue();
    for (let i = 0; i < RESET_CODE_MAX_ATTEMPTS; i++) locked = locked.withFailedAttempt();
    expect(() => locked.markUsed(NOW)).toThrow(DomainError);
  });
});
