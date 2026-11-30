# CLAUDE.md

Short English version of `doctor-app-handoff.md` (full context, decisions and plan live there, in Azerbaijani).

## Project

Clinical nutrition platform for patients with diabetes, CKD, dialysis and kidney stones.
Patient mobile app is the main product; doctor web panel is secondary.
The clinic owner is a **nephrologist**: never invent clinical thresholds, limits, stages or rules.
Put an explicit `TODO` in code and ask instead.

## Stack (pnpm + Turborepo monorepo)

| Path | What |
|---|---|
| `apps/api` | NestJS, Drizzle ORM, PostgreSQL (docker compose) |
| `apps/doctor-panel` | Next.js, Tailwind + shadcn/ui |
| `apps/mobile` | Expo SDK 58, Expo Router, react-hook-form |
| `packages/domain` (`@clinic/domain`) | Framework-free: Zod schemas, domain objects, pure functions (eGFR, BMI, unit conversion) |
| `packages/api-client` (`@clinic/api-client`) | `createApiClient(baseUrl)`, shared by mobile and panel |

Use **pnpm** only (never npm). Shared code via `workspace:*`.

## Architecture rules

- Modular monolith; each module in `apps/api/src/modules/<name>/` is hexagonal:
  `domain/` (entity + repository port with `Symbol` token), `application/` (service), `infrastructure/` (Drizzle adapter), `http/` (controller).
- Entities have `create()` (validates, generates id/createdAt), `restore()` (from DB, no validation), `toSnapshot()` (DB), `toJSON()` (API).
- Validation lives in `packages/domain` as Zod schemas, shared by API and forms.
- Domain errors extend `DomainError`; `DomainErrorFilter` maps them to HTTP. Don't throw bare `RangeError` (becomes 500), don't use Nest `NotFoundException`.
- Modules talk only through exported services, never touch each other's tables.
- Derived data (eGFR, daily totals) is computed, not stored.
- Medical facts are immutable: insert only, corrections are new records (no upsert). Patients use soft delete (`deletedAt`).
- Form model (strings, comma decimals) ≠ API model (numbers): map first, then validate with the shared schema.
- Dates: `Date` in domain, ISO string in JSON.
- Functions that need "now" take `now: Date` as a parameter (no `new Date()` inside).
- New endpoint order: domain tests → API → `api-client` method → screen.
- TS ESM: relative imports end with `.js`. Avoid `as` casts that hide bugs.

## Cross-platform (macOS + Windows)

The project is developed on two machines: Intel iMac (macOS 13, zsh) and Windows 11 (Git Bash). Everything must work on both.

- No Unix-only syntax in `package.json` scripts (`rm -rf`, `export X=`, `VAR=x cmd`, `&`). Use `rimraf`, `cross-env` or a Node script.
- Line endings: `.gitattributes` forces LF. Shell scripts and `.githooks/*` must stay LF.
- Git hooks live in `.githooks/` (POSIX `sh`), enabled by the root `prepare` script (`core.hooksPath=.githooks`). `pre-push` runs `pnpm check`.
- Docker: macOS uses **Colima** (`colima start`), Windows uses **Docker Desktop**. Always document both.

## Env files (gitignored; copy from `.env.example`)

- `.env` (root): `DATABASE_URL`, `JWT_SECRET`, `RESET_CODE_PEPPER` (each secret ≥ 32 chars, generate per machine), read by API and `drizzle.config.ts` via `process.loadEnvFile('../../.env')`.
- `apps/mobile/.env.local`: `EXPO_PUBLIC_API_URL` (machine's Wi-Fi IP, not localhost). Expo reads only its own project dir.
- `apps/doctor-panel/.env.local`: `API_URL` (server side only; the browser never calls the API, tokens are in httpOnly cookies).

## Commands

```bash
# DB  (macOS: colima start first; Windows: Docker Desktop running)
docker compose up -d
pnpm --filter @clinic/api db:migrate
pnpm --filter @clinic/domain build && pnpm --filter @clinic/api-client build

pnpm dev          # API :3000 + panel :3001
pnpm dev:mobile   # Expo
pnpm check        # lint + typecheck (mobile) + test + build (same as CI and pre-push)
curl http://localhost:3000/patients
```

## Working agreement

- Reply in Azerbaijani, plain everyday language; code and technical terms stay in English.
- Short and direct; comparison tables where useful.
- Before serious design decisions, show alternatives and let the user choose.
- Small steps, run tests after each. Double-check formulas, SQL and types; say when unsure.
- Small conventional commits on `feature/...` or `chore/...` branches.
- **Never commit or push unless asked. Always ask before pushing.**
