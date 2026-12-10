import tseslint from 'typescript-eslint';
import pluginLazydsh from './eslint-plugin-dspi/index.ts';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      '.piclaw/**',
      'vendor/**',
      'dspi-ofm-**/',
      '**/dspi-ofm-*/**',
      'eslint-plugin-dspi/**', // ignore plugin source itself
    ],
  },
  ...tseslint.config(
    // Load custom dspi plugin
    {
      plugins: {
        dspi: pluginLazydsh,
      },
    },
    {
      files: ['src/**/*.ts'],
      rules: {
        // Type safety: ban unsafe `any`
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/explicit-module-boundary-types': 'warn',
        // Unused
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
        ],
        // Architecture: enforce layering from AGENTS.md
        // runtime/ may only import contracts and utils/ (not interactive-mode/)
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['../interactive-mode/**', './interactive-mode/**'],
                message:
                  'runtime/ must not import from interactive-mode/ (layering violation: runtime/ may only import contracts and utils/)',
              },
            ],
          },
        ],
        // No console.log in production code paths (allow in scripts/)
        'no-console': ['warn', { allow: ['warn', 'error'] }],
        // Custom dspi rules (Principle 6: prose → executable checks)
        'dspi/no-sync-io-in-async': 'error',
        'dspi/panel-dismiss-in-finally': 'error',
        'dspi/ctx-function-wrapper': 'error',
      },
    },
    {
      files: ['src/runtime/**/*.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['../interactive-mode/**'],
                message: 'runtime/ must not import from interactive-mode/ (layering violation)',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['src/utils/**/*.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['../runtime/**', '../interactive-mode/**'],
                message:
                  'utils/ must not import from runtime/ or interactive-mode/ (layering violation)',
              },
            ],
          },
        ],
      },
    },
    {
      files: ['scripts/**/*.ts', 'test/**/*.ts'],
      rules: {
        '@typescript-eslint/no-explicit-any': 'off',
        'no-console': 'off',
        'dspi/no-sync-io-in-async': 'off',
        'dspi/panel-dismiss-in-finally': 'off',
        'dspi/ctx-function-wrapper': 'off',
      },
    },
    {
      files: ['src/runtime/custom-providers/ofm-provider/**/*.ts'],
      rules: {
        '@typescript-eslint/no-explicit-any': 'off',
      },
    },
  ),
);
