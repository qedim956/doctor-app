// Imports a recipe file into the DB (foods must be imported first). A recipe with the same
// key and version is left untouched, so running it again is safe.
// Usage (from the repo root):
//   pnpm --filter @clinic/api import-recipes -- content/recipes/recipes.v1.json
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { DomainError } from '../common/errors.js';
import { RecipesService } from '../modules/recipes/application/recipes.service.js';

try {
  process.loadEnvFile('../../.env');
} catch {
  // no .env in prod; variables come from the environment
}

async function main() {
  const file = process.argv.slice(2).find((a) => a !== '--');
  if (!file) throw new Error('JSON faylının yolunu verin, məs. content/recipes/recipes.v1.json');
  const raw: unknown = JSON.parse(readFileSync(resolve(file), 'utf8'));
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const r = await app.get(RecipesService).import(raw, new Date());
    console.log(`Reseptlər: ${r.total}, yeni yazıldı: ${r.inserted}, artıq var idi: ${r.skipped}.`);
  } finally {
    await app.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof DomainError || e instanceof Error ? `Xəta: ${e.message}` : e);
  process.exit(1);
});
