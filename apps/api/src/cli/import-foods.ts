// Imports a food source file into the DB. Existing foods (same source, version, source id)
// are left untouched, so running it again is safe.
// Usage (from the repo root):
//   pnpm --filter @clinic/api import-foods -- content/foods/foods.v1.json
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
  const file = process.argv.slice(2).find((a) => a !== '--');
  if (!file) throw new Error('JSON faylının yolunu verin, məs. content/foods/foods.v1.json');
  const raw: unknown = JSON.parse(readFileSync(resolve(file), 'utf8'));
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const r = await app.get(FoodsService).import(raw, new Date());
    console.log(`Qidalar: ${r.total}, yeni yazıldı: ${r.inserted}, artıq var idi: ${r.skipped}. Yeni qidalar "yoxlanılmayıb" statusundadır.`);
  } finally {
    await app.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof DomainError || e instanceof Error ? `Xəta: ${e.message}` : e);
  process.exit(1);
});
