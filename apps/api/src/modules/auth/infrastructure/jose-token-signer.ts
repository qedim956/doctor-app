import { jwtVerify, SignJWT } from 'jose';
import { USER_ROLES, type UserRole } from '@clinic/domain';
import { ACCESS_TOKEN_TTL_MS } from '../domain/auth.constants.js';
import type { AccessClaims, TokenSigner } from '../application/ports.js';

const ISSUER = 'clinic-api';
const AUDIENCE = 'clinic-app';
const ALG = 'HS256';

function isRole(x: unknown): x is UserRole {
  return USER_ROLES.some((role) => role === x);
}

export class JoseTokenSigner implements TokenSigner {
  private readonly key: Uint8Array;

  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  async signAccess(claims: AccessClaims, now: Date): Promise<string> {
    const iat = Math.floor(now.getTime() / 1000);
    return new SignJWT({ role: claims.role, pid: claims.patientId, mcp: claims.mustChangePassword })
      .setProtectedHeader({ alg: ALG })
      .setSubject(claims.userId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt(iat)
      .setExpirationTime(iat + ACCESS_TOKEN_TTL_MS / 1000)
      .sign(this.key);
  }

  async verifyAccess(token: string, now: Date): Promise<AccessClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: [ALG], // never accept "none" or another alg from the header
        issuer: ISSUER,
        audience: AUDIENCE,
        currentDate: now,
        requiredClaims: ['sub', 'exp', 'iat'],
      });
      const { sub, role, pid, mcp } = payload;
      if (typeof sub !== 'string' || !isRole(role) || typeof mcp !== 'boolean') return null;
      if (pid !== null && typeof pid !== 'string') return null;
      return { userId: sub, role, patientId: pid, mustChangePassword: mcp };
    } catch {
      return null;
    }
  }
}
