import { defineConfig } from 'vite-plus';

export default defineConfig({
  pack: {
    entry: ['src/cli.ts', 'src/plugin.ts', 'src/runtime/dsh-boot.ts'],
    platform: 'node',
    format: 'esm',
    target: 'node24',
    clean: true,
  },
  server: {
    port: 3000,
    open: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    testTimeout: 120_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
    },
  },
  fmt: {
    singleQuote: true,
    semi: true,
    tabWidth: 2,
    trailingComma: 'all',
    printWidth: 100,
  },
  lint: {
    ignorePatterns: ['src/runtime/custom-providers/ofm-provider/test/**', 'eslint-plugin-dspi/**'],
    options: { typeAware: true, typeCheck: true },
  },
  staged: {
    '*.{ts,tsx}': 'vp check --fix',
    '*.{json,md,css}': 'vp fmt',
  },
});
