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
      // No-new-debt ratchet (FULL-ORDER §3/§16): floor is set just below the
      // measured baseline of 2026-12-15 (38.99% stmts / 34.61% branch /
      // 36% funcs / 39.8% lines) so a regression fails CI. Raise the floor
      // as coverage improves — target §3: 80% — never lower it silently.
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
    trailingComma: 'all',
    printWidth: 100,
  },
  lint: {
    plugins: ['import', 'node', 'typescript', 'unicorn', 'oxc'],
    // JS plugins: the dspi architecture rules, now loadable by oxlint
    // (Node >= 22.18 loads TypeScript plugin files natively via type-stripping).
    // Rule names are namespaced `dspi/…` by the plugin's own name.
    jsPlugins: ['./eslint-plugin-dspi/index.ts'],
    rules: {
      'eslint/no-console': ['error', { allow: ['warn', 'error'] }],
      'typescript/no-explicit-any': 'error',
      'dspi/no-sync-io-in-async': 'error',
      'dspi/panel-dismiss-in-finally': 'error',
      'dspi/ctx-function-wrapper': 'error',
      // FULL-ORDER §3 — temporary tree-wide measurement pass; narrowed to
      // the compliant ratchet set once the per-file counts are known.
      'eslint/max-lines-per-function': ['error', { max: 20 }],
      'eslint/complexity': ['error', 10],
      'eslint/max-depth': ['error', 3],
    },
    overrides: [
      {
        // FULL-ORDER §3: UI code gets the 50-line budget, business 20.
        files: ['src/interactive-mode/**'],
        rules: { 'eslint/max-lines-per-function': ['error', { max: 50 }] },
      },
      // ===== Q-1 ratchet exclusions (FULL-ORDER §3) =====
      // 102 of 192 src files violate ≤20/≤50 lines, cx≤10 or depth≤3 today.
      // DEFAULT IS STRICT: every file not listed here is enforced. Delete a
      // file's entry when its violations are fixed — that is the ratchet.
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/cli.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/approval.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/auth-flow.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/bash-execution.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/bug-report.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/cli-auth.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/clipboard.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/command-runner.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/assistant-message.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/config-selector.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/custom-editor.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/extension-editor.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/extension-selector.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/first-time-setup.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/loaded-resources.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/login-dialog.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/oauth-selector.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/scoped-models-selector.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/session-selector-search.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/status-container.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/theme-selector.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // max-lines ≤50 is now CLEAN (was 24 violations, all extracted
        // 2026-12-16: flattenTree 138, applyFilter 93+57, handleInput 124,
        // recalculateVisualStructure 112, render 97, getEntryDisplayText 91,
        // getSearchableText 59, seedChildStack 56, handleNavigationKey 54).
        // Enforced from now on. Complexity/depth (13 functions, mostly
        // switch-dispatch render code) still open — next Q-1 round.
        files: ['src/interactive-mode/components/tree-selector.ts'],
        rules: {
          'eslint/max-lines-per-function': ['error', { max: 50 }],
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/trust-selector.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/user-message-selector.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/components/welcome.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/crash-handler.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/detail.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/extension-ui-context.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/extensions.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/external-editor.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/footer-data-provider.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/footer.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/highlight.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/history.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/model-picker.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/model-selector.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/question.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/session-select.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/session-selector.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/settings-selector.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/settings-store.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/stream-highlight.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/terminal-lost.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/theme/theme.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/ui-callbacks.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/ui-commands.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/ui-connect.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // max-lines ≤50 is now CLEAN (was 13 violations, extracted
        // 2026-12-16: buildSuffix 132 → 7 per-tool helpers, getTarget 67 →
        // targetFor, record 82 → createToolEntry/finishBashEntry/
        // readImageResultText). Enforced from now on.
        // Complexity/depth (7 functions — switch-dispatch and condition-heavy
        // render code) still open — next Q-1 round.
        files: ['src/interactive-mode/tools.ts'],
        rules: {
          'eslint/max-lines-per-function': ['error', { max: 50 }],
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // max-lines ≤50 is now CLEAN (was 11 violations, extracted
        // 2026-12-16 — the streaming core: executeTurn 276 → streamTurn +
        // 12 helpers, handleSubmit 116 → gate/credential/record helpers,
        // renderSessionEvent 111 → status/side-effects/row helpers).
        // Enforced from now on.
        // Complexity (6 functions, 2-4 points over — the notification
        // dispatcher and the submit gates) still open — next Q-1 round.
        files: ['src/interactive-mode/ui-streaming.ts'],
        rules: {
          'eslint/max-lines-per-function': ['error', { max: 50 }],
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/ui-keybindings.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/ui-lifecycle.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/ui.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/interactive-mode/utils/version.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/plugin.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime-events.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/catalog.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-deferred.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/kilo-row-to-model.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/merge-rosters.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/bun-fetch.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/catalog.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/chains.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/fingerprint.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/index.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/kilo.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/lane.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/opencode-bridge.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/opencode-sdk.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/opencode.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // max-lines ≤20 is now CLEAN (was 22 violations, all extracted
        // 2026-12-16 across two rounds: remapToolReferences, shapeToolSurface,
        // rewriteChatRecord, officialEnvironment, gatewayHeaders,
        // injectOfficialPrompt, declarationsFromLegacyFunctions,
        // rewriteClaudeRecord, dropUnservedHistory). Enforced from now on.
        // Complexity (4 pre-existing functions, 1-4 points over) still open.
        files: ['src/runtime/custom-providers/ofm-provider/opencode-o2a.ts'],
        rules: {
          'eslint/max-lines-per-function': ['error', { max: 20 }],
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/saver-store.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/token-saver/autodetect.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/token-saver/filters/buildOutput.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/token-saver/filters/dedupLog.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/token-saver/filters/find.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/token-saver/filters/gitDiff.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/token-saver/filters/gitLog.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/token-saver/filters/gitStatus.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/token-saver/filters/grep.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/token-saver/filters/ls.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/token-saver/filters/searchList.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/token-saver/filters/tree.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/token-saver/index.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/custom-providers/ofm-provider/transport.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/deferred.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/dsh-boot.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/hook-host.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/loop-mode.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/native-commands.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/pending-runtime.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/plugin-patch.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/preferences.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/upgrade.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/runtime/vibe-mode.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/utils/health.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/utils/limits.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/utils/logger.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/utils/metrics.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/utils/resilience.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        // Excluded until FULL-ORDER-AUDIT.md Task Queue Q-1 clears it.
        files: ['src/utils/stats.ts'],
        rules: {
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        files: ['test/**', 'scripts/**', 'packages/**'],
        rules: {
          'typescript/no-explicit-any': 'off',
          'node/no-sync': 'off',
          'eslint/no-console': 'off',
          // §3 function-size/complexity budgets apply to shipped src code;
          // test bodies and one-off scripts are tooling with their own gates.
          'eslint/max-lines-per-function': 'off',
          'eslint/complexity': 'off',
          'eslint/max-depth': 'off',
        },
      },
      {
        files: ['src/runtime/custom-providers/ofm-provider/**'],
        rules: { 'typescript/no-explicit-any': 'off' },
      },
      {
        // This module's entire job is to replace and restore the console
        // methods; no-console would flag every one of those references.
        files: ['src/interactive-mode/tui-console.ts'],
        rules: { 'eslint/no-console': 'off' },
      },
      {
        files: ['src/runtime/**'],
        rules: {
          'eslint/no-restricted-imports': ['error', { patterns: ['**/interactive-mode/**'] }],
        },
      },
      {
        files: ['src/utils/**'],
        rules: {
          'eslint/no-restricted-imports': [
            'error',
            { patterns: ['**/runtime/**', '**/interactive-mode/**'] },
          ],
        },
      },
    ],
    ignorePatterns: [
      'src/runtime/custom-providers/ofm-provider/test/**',
      // The plugin is lint tooling: its quality mechanism is its own test
      // suite (test/dspi-rules.test.ts), not the app lint gate. This matches
      // the boundary the eslint.config.mjs era declared.
      'eslint-plugin-dspi/**',
      'coverage',
      'tmp',
      'dspi-ofm-*',
      '**/dspi-ofm-*/**',
    ],
    options: { typeAware: true, typeCheck: true },
  },
  staged: {
    '*.{ts,tsx}': 'vp check --fix',
    '*.{json,md,css}': 'vp fmt',
  },
});
