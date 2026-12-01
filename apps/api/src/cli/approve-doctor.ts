// Approves (or rejects) a self-registered doctor until the admin panel exists (CLAUDE.md §14).
// Usage (from the repo root):
//   pnpm --filter @clinic/api approve-doctor -- --email hekim@klinika.az
//   pnpm --filter @clinic/api approve-doctor -- --email hekim@klinika.az --reject
import { NestFactory } from '@nestjs/core';
import { emailSchema } from '@clinic/domain';
import { AppModule } from '../app.module.js';
import { DomainError } from '../common/errors.js';
import { CareTeamService } from '../modules/care-team/application/care-team.service.js';
import { USER_REPOSITORY, type UserRepository } from '../modules/auth/domain/auth.repositories.js';

try {
  process.loadEnvFile('../../.env');
} catch {
  // no .env in prod; variables come from the environment
}

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = emailSchema.safeParse(argValue('--email'));
  if (!email.success) throw new Error('--email verin, məs. --email hekim@klinika.az');
  const status = process.argv.includes('--reject') ? 'rejected' : 'approved';

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const user = await app.get<UserRepository>(USER_REPOSITORY).findByEmail(email.data);
    if (!user || user.role !== 'doctor') throw new Error('Bu email ilə həkim hesabı yoxdur');
    await app.get(CareTeamService).setApproval(user.id, status, new Date());
    console.log(`${email.data}: ${status === 'approved' ? 'təsdiqləndi' : 'rədd edildi'}`);
  } finally {
    await app.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof DomainError || e instanceof Error ? `Xəta: ${e.message}` : e);
  process.exit(1);
});
