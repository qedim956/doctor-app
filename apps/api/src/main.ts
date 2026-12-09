import { NestFactory } from '@nestjs/core';
import { API_PREFIX } from '@clinic/domain';
import { AppModule } from './app.module.js';
import { DomainErrorFilter } from './common/domain-error.filter.js';

try {
  process.loadEnvFile('../../.env');
} catch {
  // prod-da .env faylı olmur, dəyişənlər serverdən gəlir
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix(API_PREFIX.slice(1));
  app.enableCors({ origin: ['http://localhost:3001'] });
  app.useGlobalFilters(new DomainErrorFilter());
  await app.listen(process.env.PORT ?? 3000);
}

await bootstrap();