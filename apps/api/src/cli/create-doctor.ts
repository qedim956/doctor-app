// Creates a doctor account (there is no public sign-up).
// Usage (from apps/api):  pnpm create-doctor            → asks for email and password
//                         pnpm create-doctor -- --email hekim@klinika.az
import { createInterface } from 'node:readline/promises';
import { NestFactory } from '@nestjs/core';
import { emailSchema, newPasswordSchema } from '@clinic/domain';
import { AppModule } from '../app.module.js';
import { DomainError } from '../common/errors.js';
import { AuthService } from '../modules/auth/application/auth.service.js';

try {
  process.loadEnvFile('../../.env');
} catch {
  // no .env in prod; variables come from the environment
}

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

// One shared line reader: separate readline instances would lose piped input.
let lines: AsyncIterator<string> | null = null;
let rl: ReturnType<typeof createInterface> | null = null;

async function ask(question: string): Promise<string> {
  rl ??= createInterface({ input: process.stdin, terminal: false });
  lines ??= rl[Symbol.asyncIterator]();
  process.stdout.write(question);
  const next = await lines.next();
  if (next.done) throw new Error('Giriş bitdi');
  return next.value;
}

/** Hidden input on a real TTY; terminals without raw mode (e.g. Git Bash/mintty) fall back to visible input. */
async function askHidden(question: string): Promise<string> {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    process.stdout.write('(Bu terminal parolu gizlədə bilmir, yazdığınız görünəcək.)\n');
    return ask(question);
  }
  process.stdout.write(question);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  return new Promise((resolve, reject) => {
    let value = '';
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          cleanup();
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          cleanup();
          reject(new Error('Ləğv edildi'));
          return;
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    const cleanup = () => {
      process.stdin.off('data', onData);
      process.stdin.setRawMode(false);
      process.stdin.pause();
    };
    process.stdin.on('data', onData);
  });
}

async function main() {
  const email = emailSchema.safeParse(argValue('--email') ?? (await ask('Həkimin emaili: ')));
  if (!email.success) throw new Error(email.error.issues[0]?.message ?? 'Email düzgün deyil');

  const password = await askHidden('Parol: ');
  const parsed = newPasswordSchema.safeParse(password);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Parol düzgün deyil');
  if ((await askHidden('Parolu təkrarlayın: ')) !== password) throw new Error('Parollar eyni deyil');
  rl?.close();

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const doctor = await app.get(AuthService).createDoctor(
      { email: email.data, password: parsed.data },
      new Date(),
    );
    console.log(`Həkim hesabı yaradıldı: ${doctor.email} (id: ${doctor.id})`);
  } finally {
    await app.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof DomainError || e instanceof Error ? `Xəta: ${e.message}` : e);
  process.exit(1);
});
