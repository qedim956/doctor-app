import { Inject, Injectable } from '@nestjs/common';
import { msg } from '@clinic/domain';
import { eq } from 'drizzle-orm';
import { ConflictError } from '../../../common/errors.js';
import { type Db, DB } from '../../../db/db.module.js';
import type { UserRepository } from '../domain/auth.repositories.js';
import { User } from '../domain/user.js';
import { isUniqueViolation } from '../../../db/pg-errors.js';
import { usersTable } from './users.table.js';

@Injectable()
export class DrizzleUserRepository implements UserRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(user: User): Promise<void> {
    try {
      await this.db.insert(usersTable).values(user.toSnapshot());
    } catch (e) {
      if (isUniqueViolation(e)) {
        throw new ConflictError(msg('account_exists'));
      }
      throw e;
    }
  }

  async updatePassword(user: User): Promise<void> {
    const { id, passwordHash, mustChangePassword, passwordChangedAt } = user.toSnapshot();
    await this.db
      .update(usersTable)
      .set({ passwordHash, mustChangePassword, passwordChangedAt })
      .where(eq(usersTable.id, id));
  }

  async updateLanguage(user: User): Promise<void> {
    const { id, language } = user.toSnapshot();
    await this.db.update(usersTable).set({ language }).where(eq(usersTable.id, id));
  }

  async findById(id: string): Promise<User | null> {
    return this.findOne(eq(usersTable.id, id));
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.findOne(eq(usersTable.email, email));
  }

  async findByPatientId(patientId: string): Promise<User | null> {
    return this.findOne(eq(usersTable.patientId, patientId));
  }

  private async findOne(where: ReturnType<typeof eq>): Promise<User | null> {
    const [row] = await this.db.select().from(usersTable).where(where).limit(1);
    return row ? User.restore(row) : null;
  }
}
