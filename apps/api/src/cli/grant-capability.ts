// Grants (or revokes) a capability to a doctor account from the server: the bootstrap for the
// first admin; afterwards admins manage this in the panel (CLAUDE.md §5, §14).
// Usage (from the repo root):
//   pnpm --filter @clinic/api grant-capability -- --email hekim@klinika.az --capability admin
//   pnpm --filter @clinic/api grant-capability -- --email hekim@klinika.az --capability clinical_reviewer --revoke
import { NestFactory } from '@nestjs/core';
import { capabilitySchema, emailSchema } from '@clinic/domain';
import { AppModule } from '../app.module.js';
import { DomainError } from '../common/errors.js';
import { CapabilitiesService } from '../modules/auth/application/capabilities.service.js';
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
  const capability = capabilitySchema.safeParse(argValue('--capability'));
  if (!capability.success) throw new Error('--capability admin | clinical_reviewer');
  const revoke = process.argv.includes('--revoke');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const service = app.get(CapabilitiesService);
    if (revoke) {
      const user = await app.get<UserRepository>(USER_REPOSITORY).findByEmail(email.data);
      if (!user) throw new Error('Bu email ilə hesab yoxdur');
      await service.revoke(user.id, capability.data, null, new Date());
      console.log(`${email.data}: ${capability.data} götürüldü`);
    } else {
      await service.grant(email.data, capability.data, null, new Date());
      console.log(`${email.data}: ${capability.data} verildi`);
    }
  } finally {
    await app.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof DomainError || e instanceof Error ? `Xəta: ${e.message}` : e);
  process.exitCode = 1;
});
