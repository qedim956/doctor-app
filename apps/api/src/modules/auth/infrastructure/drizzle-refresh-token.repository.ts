import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import type { RefreshTokenRepository } from '../domain/auth.repositories.js';
import { RefreshToken } from '../domain/refresh-token.js';
import { refreshTokensTable } from './refresh-tokens.table.js';

@Injectable()
export class DrizzleRefreshTokenRepository implements RefreshTokenRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(token: RefreshToken): Promise<void> {
    await this.db.insert(refreshTokensTable).values(token.toSnapshot());
  }

  async findByHash(tokenHash: string): Promise<RefreshToken | null> {
    const [row] = await this.db
      .select()
      .from(refreshTokensTable)
      .where(eq(refreshTokensTable.tokenHash, tokenHash))
      .limit(1);
    return row ? RefreshToken.restore(row) : null;
  }

  async rotate(old: RefreshToken, next: RefreshToken, now: Date): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      // Conditional update = compare-and-swap: only one concurrent refresh can win.
      const updated = await tx
        .update(refreshTokensTable)
        .set({ revokedAt: now, replacedById: next.id })
        .where(
          and(
            eq(refreshTokensTable.id, old.id),
            isNull(refreshTokensTable.revokedAt),
            isNull(refreshTokensTable.replacedById),
            gt(refreshTokensTable.expiresAt, now),
          ),
        )
        .returning({ id: refreshTokensTable.id });

      if (updated.length === 0) return false;
      await tx.insert(refreshTokensTable).values(next.toSnapshot());
      return true;
    });
  }

  async revokeFamily(familyId: string, now: Date): Promise<void> {
    await this.db
      .update(refreshTokensTable)
      .set({ revokedAt: now })
      .where(and(eq(refreshTokensTable.familyId, familyId), isNull(refreshTokensTable.revokedAt)));
  }

  async revokeAllForUser(userId: string, now: Date): Promise<void> {
    await this.db
      .update(refreshTokensTable)
      .set({ revokedAt: now })
      .where(and(eq(refreshTokensTable.userId, userId), isNull(refreshTokensTable.revokedAt)));
  }
}
