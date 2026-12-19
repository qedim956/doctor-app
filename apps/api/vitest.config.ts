import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    // Specs load the real content files (foods, rules, intake); under `pnpm check` they share the CPU with
    // the other packages' builds, and the 5 s default timed out at random.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
