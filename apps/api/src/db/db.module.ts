import { Global, Logger, Module } from '@nestjs/common';
import type { Logger as DrizzleLogger } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';

export const DB = Symbol('DB');
export type Db = NodePgDatabase;

/**
 * Logs SQL text only, never the parameters: they contain password hashes,
 * token hashes and patients' medical data.
 */
class SqlOnlyLogger implements DrizzleLogger {
  private readonly logger = new Logger('SQL');
  logQuery(query: string): void {
    this.logger.debug(query);
  }
}

@Global()
@Module({
  providers: [
    {
      provide: DB,
      useFactory: () => drizzle(process.env.DATABASE_URL!, { logger: new SqlOnlyLogger() }),
    },
  ],
  exports: [DB],
})
export class DbModule {}
