import type { Capability } from '@clinic/domain';

/** A capability given to a doctor account (CLAUDE.md §5). Revoking ends the grant; rows are kept. */
export type CapabilityGrant = {
  id: string;
  userId: string;
  capability: Capability;
  grantedBy: string | null; // null: granted from the CLI (bootstrap)
  grantedAt: Date;
  revokedBy: string | null;
  revokedAt: Date | null;
};

export const CAPABILITY_REPOSITORY = Symbol('CAPABILITY_REPOSITORY');

export interface CapabilityRepository {
  /** Active (not revoked) grants of one user. */
  activeFor(userId: string): Promise<Capability[]>;
  /** All active grants, for the admin list. */
  listActive(): Promise<CapabilityGrant[]>;
  /** Returns false if the user already has this capability. */
  grant(grant: CapabilityGrant): Promise<boolean>;
  /** Returns false if there was no active grant. */
  revoke(userId: string, capability: Capability, by: string | null, now: Date): Promise<boolean>;
}
