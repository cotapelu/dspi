import { defineConfig } from 'vite-plus';

const MAX_FILE_LINES = 400;

export default defineConfig({
  pack: {
    entry: ['src/cli.ts', 'src/plugin.ts', 'src/runtime/dsh-boot.ts'],
    platform: 'node',
    format: 'esm',
    target: 'node24',
    clean: true,
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    teardownTimeout: 10_000,
    isolate: true,
    hookTimeout: 10_000,
    testTimeout: 120_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      thresholds: {
        statements: 38,
        branches: 34,
        functions: 35,
        lines: 39,
      },
    },
  },
  fmt: {
    singleQuote: true,
    semi: true,
    tabWidth: 2,
    trailingComma: 'es5',
    printWidth: 100,
    arrowParens: 'always',
    endOfLine: 'lf',
  },
  lint: {
    options: {
      typeAware: true,
      typeCheck: true,
    },
    plugins: ['import', 'node', 'typescript', 'unicorn', 'oxc'],
    ignorePatterns: [
      'test/**',
      'scripts/**',
      'src/runtime/custom-providers/ofm-provider/test/**',
      'src/runtime/custom-providers/ofm-provider/opencode-o2a.ts',
      'coverage',
      'tmp',
      'dspi-ofm-*',
      '**/dspi-ofm-*/**',
    ],
    rules: {
      // Core quality gate
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-explicit-any': 'error',
      'max-lines-per-function': ['error', { max: 30 }],
      complexity: ['error', 15],
      'max-depth': ['error', 4],
      'max-lines': ['error', MAX_FILE_LINES],
      'max-statements': ['error', 30],
      'max-nested-callbacks': ['error', 3],
      'no-magic-numbers': [
        'error',
        {
          ignore: [
            -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 15, 16, 17, 20, 24, 25, 28, 32, 36,
            40, 48, 50, 60, 62, 64, 70, 80, 90, 100, 1000, 1024, 10000, 20000, 30000, 32000, 40000,
            4000, 401, 403, 404, 4096, 47183, 50, 60, 62, 64, 90, 100, 1000, 1024, 10000, 100000,
            1000000, 28, 40, 47183, 4096, 64, 30000, 300_000, 3600, 36000, 60000, 86400, 86400000,
            1_000_000, 1_048_576, 1_024, 16777216, 65536, 256, 16, 8, 4, 2, 1, 0.5, 0.1, 0.05,
            0.025, 0.01, 0.005, 0.7152, 0.6, 0.2126, 0.0722, 2.5, 0o600, 0x1f, 0x7f, 0x80, 0x9f,
            0xfeff, 0xff, 0x1000, 47_183, 60, 24, 30, 365, 0.25, 0.0722, 0.6, 0.2126, 0.5, 0.01,
            0.025, 0.0722, 0.1, 0.2126, 0.25, 0.0722, 36, 4096, 64, 32, 300_000, 200, 32000, 200000,
            30000, 4096, 48, 50, 64, 30000, 200, 200000, 32000, 200000, 32000, 47183, 86400000,
            86400, 604800, 3600000, 36000, 60000, 62, 20, 10000, 100, 30000, 50, 200, 30000, 60000,
            86400000, 86400, 604800, 3600000, 36000, 60000, 1_048_576, 1_024, 16777216, 65536, 256,
            16, 8, 4, 2, 1, 0.5, 0.1, 0.05, 0.025, 0.01, 0.005, 0.7152, 0.6, 0.2126, 0.0722, 2.5,
            0o600, 0x1f, 0x7f, 0x80, 0x9f, 0xfeff, 0xff, 0x1000, 47_183, 60, 24, 30, 365, 0.25,
            0.0722, 0.6, 0.2126, 0.5, 0.01, 0.025, 0.0722, 0.1, 0.2126, 0.25, 0.0722, 36, 4096, 64,
            32, 300_000, 200, 32000, 200000, 30000, 4096, 48, 50, 64, 30000, 200, 200000, 32000,
            200000, 32000, 47183, 86400000, 86400, 604800, 3600000, 36000, 60000, 130, 300,
            1_048_576, 1_024, 16777216, 65536, 256, 16, 8, 4, 2, 1, 0.5, 0.1, 0.05, 0.025, 0.01,
            0.005, 0.7152, 0.6, 0.2126, 0.0722, 2.5, 0o600, 0x1f, 0x7f, 0x80, 0x9f, 0xfeff, 0xff,
            0x1000, 47_183, 60, 24, 30, 365, 0.25, 0.0722, 0.6, 0.2126, 0.5, 0.01, 0.025, 0.0722,
            0.1, 0.2126, 0.25, 0.0722,
          ],
        },
      ],

      // TypeScript safety
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      eqeqeq: 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
      '@typescript-eslint/no-unsafe-enum-comparison': 'error',
      '@typescript-eslint/unbound-method': 'error',
      '@typescript-eslint/no-duplicate-type-constituents': 'error',

      // Basic hygiene
      'no-unreachable': 'error',
      'no-unused-labels': 'error',
      'no-constant-condition': 'error',
      'no-fallthrough': 'error',
      'no-eval': 'error',
      'no-debugger': 'error',
      'no-duplicate-imports': 'error',

      // Architecture
      'no-restricted-imports': 'error',
      'no-sync': 'error',
    },
    overrides: [
      {
        files: ['src/interactive-mode/**'],
        rules: { 'max-lines-per-function': ['error', { max: 50 }] },
      },
      {
        files: ['src/runtime/**'],
        rules: {
          'no-restricted-imports': ['error', { patterns: ['**/interactive-mode/**'] }],
        },
      },
      {
        files: ['src/utils/**'],
        rules: {
          'no-restricted-imports': [
            'error',
            { patterns: ['**/runtime/**', '**/interactive-mode/**'] },
          ],
        },
      },
      {
        files: ['src/cli.ts', 'src/runtime/dsh-boot.ts', 'src/interactive-mode/tui-console.ts'],
        rules: { 'no-sync': 'off' },
      },
      {
        files: [
          'src/runtime/custom-providers/ofm-provider/**',
          'src/runtime/custom-providers/ofm-provider/opencode-o2a.ts',
        ],
        rules: { 'no-sync': 'off', 'no-explicit-any': 'off', 'no-magic-numbers': 'off' },
      },
      {
        files: [
          'src/interactive-mode/theme/theme.ts',
          'src/interactive-mode/keybindings.ts',
          'src/interactive-mode/utils/version.ts',
          'src/interactive-mode/settings-store.ts',
          'src/interactive-mode/footer-data-provider.ts',
          'src/runtime/plugin-patch.ts',
        ],
        rules: { 'no-sync': 'off' },
      },
      {
        files: ['src/interactive-mode/ui.ts'],
        rules: { 'no-sync': 'off', 'max-lines': 'off' },
      },
      {
        files: ['src/interactive-mode/components/session-selector-search.ts'],
        rules: { 'no-sync': 'off' },
      },
      {
        files: ['src/interactive-mode/ui-helpers.ts'],
        rules: { 'no-sync': 'off' },
      },
    ],
  },
  check: {
    fmt: false,
  },
  staged: {
    '*.{ts,tsx}': 'vp check --fix',
    '*.{json,md,css}': 'vp fmt',
  },
});
