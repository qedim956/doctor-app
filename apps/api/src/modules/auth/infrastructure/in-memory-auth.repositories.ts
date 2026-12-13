import type { Capability } from '@clinic/domain';
import type { CapabilityGrant, CapabilityRepository } from '../domain/capabilities.js';
import { ConflictError } from '../../../common/errors.js';
import { msg } from '@clinic/domain';
import type {
  PasswordResetCodeRepository,
  RefreshTokenRepository,
  UserRepository,
} from '../domain/auth.repositories.js';
import { PasswordResetCode } from '../domain/password-reset-code.js';
import { RefreshToken } from '../domain/refresh-token.js';
import { User } from '../domain/user.js';

// Test doubles with the same semantics as the Drizzle adapters.

export class InMemoryUserRepository implements UserRepository {
  private readonly rows = new Map<string, ReturnType<User['toSnapshot']>>();

  async insert(user: User): Promise<void> {
    const s = user.toSnapshot();
    for (const r of this.rows.values()) {
      if (r.email === s.email || (s.patientId !== null && r.patientId === s.patientId)) {
        throw new ConflictError(msg('account_exists'));
      }
    }
    this.rows.set(s.id, s);
  }

  async updatePassword(user: User): Promise<void> {
    const s = user.toSnapshot();
    const row = this.rows.get(s.id);
    if (row) this.rows.set(s.id, { ...row, passwordHash: s.passwordHash, mustChangePassword: s.mustChangePassword, passwordChangedAt: s.passwordChangedAt });
  }

  async updateLanguage(user: User): Promise<void> {
    const s = user.toSnapshot();
    const row = this.rows.get(s.id);
    if (row) this.rows.set(s.id, { ...row, language: s.language });
  }

  async findById(id: string) {
    const r = this.rows.get(id);
    return r ? User.restore(r) : null;
  }

  async findByEmail(email: string) {
    const r = [...this.rows.values()].find((x) => x.email === email);
    return r ? User.restore(r) : null;
  }

  async findByPatientId(patientId: string) {
    const r = [...this.rows.values()].find((x) => x.patientId === patientId);
    return r ? User.restore(r) : null;
  }
}

export class InMemoryRefreshTokenRepository implements RefreshTokenRepository {
  readonly rows = new Map<string, ReturnType<RefreshToken['toSnapshot']>>();

  async insert(token: RefreshToken): Promise<void> {
    const s = token.toSnapshot();
    this.rows.set(s.id, s);
  }

  async findByHash(tokenHash: string) {
    const r = [...this.rows.values()].find((x) => x.tokenHash === tokenHash);
    return r ? RefreshToken.restore(r) : null;
  }

  async rotate(old: RefreshToken, next: RefreshToken, now: Date): Promise<boolean> {
    const row = this.rows.get(old.id);
    if (!row || row.revokedAt !== null || row.replacedById !== null || row.expiresAt <= now) return false;
    this.rows.set(old.id, { ...row, revokedAt: now, replacedById: next.id });
    await this.insert(next);
    return true;
  }

  async revokeFamily(familyId: string, now: Date): Promise<void> {
    for (const [id, r] of this.rows) {
      if (r.familyId === familyId && r.revokedAt === null) this.rows.set(id, { ...r, revokedAt: now });
    }
  }

  async revokeAllForUser(userId: string, now: Date): Promise<void> {
    for (const [id, r] of this.rows) {
      if (r.userId === userId && r.revokedAt === null) this.rows.set(id, { ...r, revokedAt: now });
    }
  }
}

export class InMemoryPasswordResetCodeRepository implements PasswordResetCodeRepository {
  private readonly rows = new Map<string, ReturnType<PasswordResetCode['toSnapshot']>>();

  async insert(code: PasswordResetCode): Promise<void> {
    const s = code.toSnapshot();
    this.rows.set(s.id, s);
  }

  async findLatestForUser(userId: string) {
    const latest = [...this.rows.values()]
      .filter((r) => r.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    return latest ? PasswordResetCode.restore(latest) : null;
  }

  async update(code: PasswordResetCode): Promise<void> {
    const s = code.toSnapshot();
    this.rows.set(s.id, s);
  }
}

export class InMemoryCapabilityRepository implements CapabilityRepository {
  readonly rows: CapabilityGrant[] = [];
  async activeFor(userId: string) {
    return this.rows.filter((g) => g.userId === userId && g.revokedAt === null).map((g) => g.capability);
  }
  async listActive() {
    return this.rows.filter((g) => g.revokedAt === null);
  }
  async grant(grant: CapabilityGrant) {
    if (this.rows.some((g) => g.userId === grant.userId && g.capability === grant.capability && g.revokedAt === null)) return false;
    this.rows.push({ ...grant });
    return true;
  }
  async revoke(userId: string, capability: Capability, by: string | null, now: Date) {
    const g = this.rows.find((x) => x.userId === userId && x.capability === capability && x.revokedAt === null);
    if (!g) return false;
    g.revokedAt = now;
    g.revokedBy = by;
    return true;
  }
}
