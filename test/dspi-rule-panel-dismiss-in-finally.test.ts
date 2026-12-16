/**
 * dspi/panel-dismiss-in-finally — the rule's own suite.
 *
 * Ported from eslint-plugin-dspi/rules/panel-dismiss-in-finally.test.ts, which
 * imported RuleTester from 'eslint' — a package this tree never installed, so
 * the suite could not run. The toolchain is oxlint (vite-plus); its
 * plugins-dev export provides the ESLint-compatible RuleTester.
 *
 * Cases updated on 2026-12-15 for the semantics measured against the real
 * codebase:
 * - the leak hazard is work AFTER showPanel (a throwable statement leaves the
 *   overlay up); showPanel as the last statement has no leak path;
 * - dismissPanel wired as an onCancel callback is deferred cleanup, not a
 *   missing finally;
 * - the ctx-surface call shape `ctx.showPanel(x)` is the dominant one in
 *   ui-panels.ts and must be matched, not only the bare `showPanel(x)`.
 */
import { test } from 'vite-plus/test';
import { RuleTester } from 'oxlint/plugins-dev';
import rule from '../eslint-plugin-dspi/rules/panel-dismiss-in-finally.ts';

const tester = new RuleTester({
  languageOptions: { sourceType: 'module', parserOptions: { lang: 'ts' } },
});

test('panel-dismiss-in-finally', () => {
  tester.run('panel-dismiss-in-finally', rule, {
    valid: [
      // showPanel inside try with dismiss in the finally.
      `
    try {
      const handle = showPanel(panel);
      doSomething();
    } finally {
      dismissPanel();
    }
    `,
      `
    try {
      const handle = showPanel(panel);
      doSomething();
    } finally {
      dismissPanel(handle);
    }
    `,
      `
    try {
      const handle = showPanel(panel);
      doSomething();
    } finally {
      dismissPanel(true);
    }
    `,
      `
    try {
      showPanel(panel1);
      showPanel(panel2);
    } finally {
      dismissPanel(true);
    }
    `,
      // Nested try/finally, and awaitable work inside try.
      `
    try {
      try {
        const h = showPanel(p);
      } finally {
        dismissPanel();
      }
    } finally {
      cleanup();
    }
    `,
      `
    async function foo() {
      try {
        const h = showPanel(p);
        await something();
      } finally {
        dismissPanel(h);
      }
    }
    `,
      // The codebase's dominant pattern: the panel owns its dismissal through
      // the cancel callback, and showPanel is the last statement.
      `
    export async function openTodoPanel(ctx) {
      const panel = new TodoPanelComponent({ onCancel: () => dismissPanel(ctx) });
      ctx.showPanel(panel);
    }
    `,
      // showPanel as the last statement, no awaitable work after it.
      `showPanel(panel);`,
      // dismissPanel reached through a callback is deferred cleanup.
      `openPanel({ onCancel: () => dismissPanel(ctx) });`,
      // showPanel in a test file is exempt.
      { code: `showPanel(panel); await work();`, filename: '/test/foo.test.ts' },
    ],
    invalid: [
      // Statement after showPanel, no finally → overlay leaks on throw.
      // Both the module-level and the ctx-surface call shapes.
      {
        code: `
      export async function openThing(ctx) {
        ctx.showPanel(panel);
        await riskyWork();
      }
      `,
        errors: [{ messageId: 'missingDismiss' }],
      },
      {
        code: `showPanel(panel); doSomething();`,
        errors: [{ messageId: 'missingDismiss' }],
      },
      {
        code: `
      export async function openOther(ctx) {
        this.showPanel(panel);
        riskyWork();
      }
      `,
        errors: [{ messageId: 'missingDismiss' }],
      },
      // A finally that dismisses the WRONG handle still leaks the overlay.
      {
        code: `
      try {
        const handle = showPanel(panel);
        doSomething();
      } finally {
        dismissPanel(otherHandle);
      }
      `,
        errors: [{ messageId: 'missingDismiss' }],
      },
      // dismissPanel in direct statement flow outside any finally.
      {
        code: `
      try {
        const handle = showPanel(panel);
        doSomething();
      } finally {
      }
      dismissPanel(handle);
      `,
        errors: [{ messageId: 'missingDismiss' }, { messageId: 'dismissNotInFinally' }],
      },
      {
        code: `dismissPanel(handle);`,
        errors: [{ messageId: 'dismissNotInFinally' }],
      },
    ],
  });
});
