/**
 * dspi/ctx-function-wrapper — the rule's own suite.
 *
 * Ported from eslint-plugin-dspi/rules/ctx-function-wrapper.test.ts, which
 * imported RuleTester from 'eslint' — a package this tree never installed, so
 * the suite could not run. The toolchain is oxlint (vite-plus); its
 * plugins-dev export provides the ESLint-compatible RuleTester.
 *
 * Cases updated on 2026-12-15 for the signature-based semantics measured
 * against ui.ts: the rule resolves the assigned identifier's declaration in
 * the same file and only fires when its first parameter really is `ctx`.
 * That distinguishes the genuine hazard (an imported ctx-first function
 * assigned bare) from ui.ts's local closures, which already captured ctx
 * (`function select(items) { return selectFlow(ctx, items); }`) and are
 * correct bare — the name-only version of this rule reported 33 false
 * positives on exactly those closures.
 */
import { test } from 'vite-plus/test';
import { RuleTester } from 'oxlint/plugins-dev';
import rule from '../eslint-plugin-dspi/rules/ctx-function-wrapper.ts';

const tester = new RuleTester({
  languageOptions: { sourceType: 'module', parserOptions: { lang: 'ts' } },
});

test('ctx-function-wrapper', () => {
  tester.run('ctx-function-wrapper', rule, {
    valid: [
      // Wrapped assignments.
      `ctx.handleSlashCommand = (text) => handleSlashCommand(ctx, text);`,
      `ctx.executeTurn = function(text, fromQueue) { return executeTurn(ctx, text, fromQueue); };`,
      `Object.assign(ctx, { handleSlashCommand: (text) => handleSlashCommand(ctx, text) });`,
      `ctx.pickModel = (opts) => pickModel(ctx, opts);`,
      // Not a ctx-list name at all.
      `ctx.foo = createHandler();`,
      // A local closure that already captured ctx: bare is correct. (ui.ts's
      // first Object.assign is ~30 of these.)
      `
    function select(items) { return selectFlow(ctx, items); }
    Object.assign(ctx, { select });
    `,
      `
    function cancelTurn() { return cancelTurnFlow(ctx); }
    Object.assign(ctx, { cancelTurn });
    `,
      // Same-name declaration with no parameters at all.
      `
    function footerSession() { return { session: 1 }; }
    Object.assign(ctx, { footerSession });
    `,
      // A destructured ctx parameter is not the ctx slot.
      `
    function connect({ route }) { return open(route); }
    Object.assign(ctx, { connect });
    `,
      { code: `ctx.handleSlashCommand = handleSlashCommand;`, filename: '/test/foo.test.ts' },
    ],
    invalid: [
      // Unresolvable (imported) identifier → conservative ctx-first.
      {
        code: `ctx.handleSlashCommand = handleSlashCommand;`,
        errors: [{ messageId: 'bareFunctionRef', data: { name: 'handleSlashCommand' } }],
      },
      {
        code: `Object.assign(ctx, { handleSlashCommand: handleSlashCommand });`,
        errors: [{ messageId: 'bareFunctionRef', data: { name: 'handleSlashCommand' } }],
      },
      {
        code: `Object.assign(ctx, { handleSlashCommand: handleSlashCommand, executeTurn: executeTurn });`,
        errors: [
          { messageId: 'bareFunctionRef', data: { name: 'handleSlashCommand' } },
          { messageId: 'bareFunctionRef', data: { name: 'executeTurn' } },
        ],
      },
      // Same-file declaration whose first parameter IS ctx.
      {
        code: `
      function pickModel(ctx) { return pick(ctx); }
      ctx.pickModel = pickModel;
      `,
        errors: [{ messageId: 'bareFunctionRef', data: { name: 'pickModel' } }],
      },
      {
        code: `
      async function connect(ctx, route) { return open(ctx, route); }
      Object.assign(ctx, { connect });
      `,
        errors: [{ messageId: 'bareFunctionRef', data: { name: 'connect' } }],
      },
      {
        code: `ctx.executeTurn = executeTurn;`,
        errors: [{ messageId: 'bareFunctionRef', data: { name: 'executeTurn' } }],
      },
      {
        code: `ctx.showPanel = showPanel;`,
        errors: [{ messageId: 'bareFunctionRef', data: { name: 'showPanel' } }],
      },
      {
        code: `ctx.dismissPanel = dismissPanel;`,
        errors: [{ messageId: 'bareFunctionRef', data: { name: 'dismissPanel' } }],
      },
      {
        code: `ctx.add = add;`,
        errors: [{ messageId: 'bareFunctionRef', data: { name: 'add' } }],
      },
    ],
  });
});
