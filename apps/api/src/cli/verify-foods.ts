// Marks food records as verified by a clinician (CLAUDE.md §9) until the admin panel exists.
// Usage (from the repo root):
//   pnpm --filter @clinic/api verify-foods -- --by "Dr. Name" --all
//   pnpm --filter @clinic/api verify-foods -- --by "Dr. Name" rice_white_raw tomato_raw
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { DomainError } from '../common/errors.js';
import { FoodsService } from '../modules/foods/application/foods.service.js';

try {
  process.loadEnvFile('../../.env');
} catch {
  // no .env in prod; variables come from the environment
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== '--');
  const byAt = args.indexOf('--by');
  const by = byAt >= 0 ? args[byAt + 1] : undefined;
  if (!by) throw new Error('--by "Təsdiq edənin adı" verin');
  const all = args.includes('--all');
  const keys = args.filter((a, i) => !a.startsWith('--') && i !== byAt + 1);
  if (!all && keys.length === 0) throw new Error('Qida açarlarını və ya --all verin');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const n = await app.get(FoodsService).verify(all ? [] : keys, by, new Date());
    console.log(`${n} qida "yoxlanılıb" edildi (${by}).`);
  } finally {
    await app.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof DomainError || e instanceof Error ? `Xəta: ${e.message}` : e);
  process.exit(1);
});
