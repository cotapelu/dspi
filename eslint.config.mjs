import tseslint from 'typescript-eslint';
import pluginLazydsh from './eslint-plugin-lazydsh/index.ts';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      '.piclaw/**',
      'vendor/**',
      'lazydsh-ofm-**/',
      '**/lazydsh-ofm-*/**',
      'eslint-plugin-lazydsh/**', // ignore plugin source itself
    ],
  },
  ...tseslint.config(
    // Load custom lazydsh plugin
    {
      plugins: {
        lazydsh: pluginLazydsh,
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
        // Custom lazydsh rules (Principle 6: prose → executable checks)
        'lazydsh/no-sync-io-in-async': 'error',
        'lazydsh/panel-dismiss-in-finally': 'error',
        'lazydsh/ctx-function-wrapper': 'error',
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
        'lazydsh/no-sync-io-in-async': 'off',
        'lazydsh/panel-dismiss-in-finally': 'off',
        'lazydsh/ctx-function-wrapper': 'off',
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
