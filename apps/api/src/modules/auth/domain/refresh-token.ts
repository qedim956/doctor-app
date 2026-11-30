import { randomUUID } from 'node:crypto';
import { DomainError } from '../../../common/errors.js';
import { REFRESH_TOKEN_TTL_MS } from './auth.constants.js';

type RefreshTokenProps = {
  id: string;
  userId: string;
  /** All tokens created from one login share a family; reuse of an old one kills the family. */
  familyId: string;
  tokenHash: string; // sha256 of the opaque token; the token itself is never stored
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null; // set when rotated
};

export type RefreshTokenStatus = 'active' | 'expired' | 'revoked' | 'rotated';

export class RefreshToken {
  private constructor(private readonly props: RefreshTokenProps) {}

  /** New login → new family. Rotation → pass the old token's familyId. */
  static issue(
    input: { userId: string; tokenHash: string; familyId?: string },
    now: Date,
  ): RefreshToken {
    if (input.tokenHash.length === 0) throw new DomainError('Token hash-i boşdur');
    return new RefreshToken({
      id: randomUUID(),
      userId: input.userId,
      familyId: input.familyId ?? randomUUID(),
      tokenHash: input.tokenHash,
      createdAt: now,
      expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
      revokedAt: null,
      replacedById: null,
    });
  }

  static restore(props: RefreshTokenProps): RefreshToken {
    return new RefreshToken(props);
  }

  /**
   * 'rotated' = already exchanged for a newer token. Seeing it again means the token
   * was copied (theft or a buggy client): the caller must revoke the whole family.
   */
  status(now: Date): RefreshTokenStatus {
    if (this.props.replacedById !== null) return 'rotated';
    if (this.props.revokedAt !== null) return 'revoked';
    if (now.getTime() >= this.props.expiresAt.getTime()) return 'expired';
    return 'active';
  }

  /** Exchange this token for `next` (same family). Only an active token can be rotated. */
  rotate(next: RefreshToken, now: Date): RefreshToken {
    if (this.status(now) !== 'active') throw new DomainError('Token aktiv deyil');
    if (next.familyId !== this.props.familyId) throw new DomainError('Token ailəsi uyğun gəlmir');
    return new RefreshToken({ ...this.props, revokedAt: now, replacedById: next.id });
  }

  revoke(now: Date): RefreshToken {
    if (this.props.revokedAt !== null) return this;
    return new RefreshToken({ ...this.props, revokedAt: now });
  }

  get id() {
    return this.props.id;
  }
  get userId() {
    return this.props.userId;
  }
  get familyId() {
    return this.props.familyId;
  }

  toSnapshot(): RefreshTokenProps {
    return { ...this.props };
  }
}
