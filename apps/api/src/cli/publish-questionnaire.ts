// Stores a questionnaire JSON file as a new immutable version in the DB.
// Usage (from the repo root):
//   pnpm --filter @clinic/api publish-questionnaire -- content/questionnaires/intake.v10.json
// A version that already exists is refused (409): change the content → bump "version".
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { DomainError } from '../common/errors.js';
import { QuestionnairesService } from '../modules/questionnaires/application/questionnaires.service.js';

try {
  process.loadEnvFile('../../.env');
} catch {
  // no .env in prod; variables come from the environment
}

async function main() {
  const file = process.argv.slice(2).find((a) => a !== '--');
  if (!file) throw new Error('JSON faylının yolunu verin, məs. content/questionnaires/intake.v10.json');
  const raw: unknown = JSON.parse(readFileSync(resolve(file), 'utf8'));

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const { version, warnings } = await app.get(QuestionnairesService).publish(raw, new Date());
    console.log(`Yazıldı: ${version.key} v${version.version} (${version.status}), id: ${version.id}`);
    if (version.status === 'draft') console.log('DİQQƏT: draft — real xəstələrə göstərilmir (CLAUDE.md §7).');
    if (warnings.length > 0) console.log(`Xəbərdarlıqlar (${warnings.length}):\n- ${warnings.join('\n- ')}`);
  } finally {
    await app.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof DomainError || e instanceof Error ? `Xəta: ${e.message}` : e);
  process.exit(1);
});
