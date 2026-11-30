import { Inject, Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import type { PasswordResetCodeRepository } from '../domain/auth.repositories.js';
import { PasswordResetCode } from '../domain/password-reset-code.js';
import { passwordResetCodesTable } from './password-reset-codes.table.js';

@Injectable()
export class DrizzlePasswordResetCodeRepository implements PasswordResetCodeRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(code: PasswordResetCode): Promise<void> {
    await this.db.insert(passwordResetCodesTable).values(code.toSnapshot());
  }

  async findLatestForUser(userId: string): Promise<PasswordResetCode | null> {
    const [row] = await this.db
      .select()
      .from(passwordResetCodesTable)
      .where(eq(passwordResetCodesTable.userId, userId))
      .orderBy(desc(passwordResetCodesTable.createdAt))
      .limit(1);
    return row ? PasswordResetCode.restore(row) : null;
  }

  async update(code: PasswordResetCode): Promise<void> {
    const { id, usedAt, failedAttempts } = code.toSnapshot();
    await this.db
      .update(passwordResetCodesTable)
      .set({ usedAt, failedAttempts })
      .where(eq(passwordResetCodesTable.id, id));
  }
}
