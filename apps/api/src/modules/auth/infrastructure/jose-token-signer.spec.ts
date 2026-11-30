import { SignJWT } from 'jose';
import { ACCESS_TOKEN_TTL_MS } from '../domain/auth.constants.js';
import type { AccessClaims } from '../application/ports.js';
import { JoseTokenSigner } from './jose-token-signer.js';

const SECRET = 'test-secret-that-is-at-least-32-characters-long';
const NOW = new Date('2026-11-30T10:00:00.000Z');
const at = (ms: number) => new Date(NOW.getTime() + ms);

const claims: AccessClaims = {
  userId: 'user-1',
  role: 'patient',
  patientId: '737a2711-a82e-4414-ae6c-abfcc1f95d44',
  mustChangePassword: true,
};

describe('JoseTokenSigner', () => {
  const signer = new JoseTokenSigner(SECRET);

  it('round-trips the claims', async () => {
    const token = await signer.signAccess(claims, NOW);
    await expect(signer.verifyAccess(token, at(1000))).resolves.toEqual(claims);
  });

  it('round-trips a doctor (patientId null)', async () => {
    const doctor: AccessClaims = { userId: 'd1', role: 'doctor', patientId: null, mustChangePassword: false };
    const token = await signer.signAccess(doctor, NOW);
    await expect(signer.verifyAccess(token, NOW)).resolves.toEqual(doctor);
  });

  it(`expires after ${ACCESS_TOKEN_TTL_MS / 60000} minutes`, async () => {
    const token = await signer.signAccess(claims, NOW);
    await expect(signer.verifyAccess(token, at(ACCESS_TOKEN_TTL_MS - 1000))).resolves.not.toBeNull();
    await expect(signer.verifyAccess(token, at(ACCESS_TOKEN_TTL_MS + 1000))).resolves.toBeNull();
  });

  it('rejects a token signed with another secret', async () => {
    const other = new JoseTokenSigner('another-secret-that-is-also-32-characters!!');
    const token = await other.signAccess(claims, NOW);
    await expect(signer.verifyAccess(token, NOW)).resolves.toBeNull();
  });

  it('rejects a tampered payload', async () => {
    const [h, , s] = (await signer.signAccess(claims, NOW)).split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'user-1', role: 'doctor', pid: null, mcp: false })).toString(
      'base64url',
    );
    await expect(signer.verifyAccess(`${h}.${forged}.${s}`, NOW)).resolves.toBeNull();
  });

  it('rejects an unsigned ("alg": "none") token', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
    const body = Buffer.from(
      JSON.stringify({ sub: 'x', role: 'doctor', pid: null, mcp: false, iss: 'clinic-api', aud: 'clinic-app' }),
    ).toString('base64url');
    await expect(signer.verifyAccess(`${header}.${body}.`, NOW)).resolves.toBeNull();
  });

  it('rejects a validly signed token with an unknown role', async () => {
    const token = await new SignJWT({ role: 'admin', pid: null, mcp: false })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('x')
      .setIssuer('clinic-api')
      .setAudience('clinic-app')
      .setIssuedAt(Math.floor(NOW.getTime() / 1000))
      .setExpirationTime(Math.floor(NOW.getTime() / 1000) + 60)
      .sign(new TextEncoder().encode(SECRET));
    await expect(signer.verifyAccess(token, NOW)).resolves.toBeNull();
  });

  it.each(['', 'garbage', 'a.b.c'])('returns null for %j', async (token) => {
    await expect(signer.verifyAccess(token, NOW)).resolves.toBeNull();
  });
});
