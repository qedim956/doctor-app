import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { type Capability, msg } from '@clinic/domain';
import { ConflictError, DomainError, NotFoundError } from '../../../common/errors.js';
import { CAPABILITY_REPOSITORY, type CapabilityRepository } from '../domain/capabilities.js';
import { USER_REPOSITORY, type UserRepository } from '../domain/auth.repositories.js';

/** Who may do what beyond the role (CLAUDE.md §5). Checked on every request, so a revoke acts at once. */
@Injectable()
export class CapabilitiesService {
  constructor(
    @Inject(CAPABILITY_REPOSITORY) private readonly grants: CapabilityRepository,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
  ) {}

  of(userId: string): Promise<Capability[]> {
    return this.grants.activeFor(userId);
  }

  /** Active grants with the holder's email. */
  async list() {
    const grants = await this.grants.listActive();
    const users = await Promise.all([...new Set(grants.map((g) => g.userId))].map((id) => this.users.findById(id)));
    const email = new Map(users.flatMap((u) => (u ? [[u.id, u.email] as const] : [])));
    return grants.map((g) => ({ userId: g.userId, email: email.get(g.userId) ?? null, capability: g.capability, grantedAt: g.grantedAt.toISOString() }));
  }

  /** Only doctor accounts hold capabilities; patients never do. `by` null = CLI. */
  async grant(email: string, capability: Capability, by: string | null, now: Date) {
    const user = await this.users.findByEmail(email);
    if (!user || user.role !== 'doctor') throw new NotFoundError(msg('doctor_account_not_found'));
    const ok = await this.grants.grant({ id: randomUUID(), userId: user.id, capability, grantedBy: by, grantedAt: now, revokedBy: null, revokedAt: null });
    if (!ok) throw new ConflictError(msg('capability_exists'));
    return { userId: user.id, email: user.email, capability };
  }

  /** An admin cannot take their own admin capability: someone must always be able to manage accounts. */
  async revoke(userId: string, capability: Capability, by: string | null, now: Date) {
    if (by === userId && capability === 'admin') throw new DomainError(msg('capability_self_revoke'));
    if (!(await this.grants.revoke(userId, capability, by, now))) throw new NotFoundError(msg('capability_not_found'));
  }
}
