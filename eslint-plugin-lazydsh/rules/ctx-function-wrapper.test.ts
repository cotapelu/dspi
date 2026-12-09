import { RuleTester } from 'eslint';
import rule from './ctx-function-wrapper.ts';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
});

tester.run('ctx-function-wrapper', rule, {
  valid: [
    `ctx.handleSlashCommand = (text) => handleSlashCommand(ctx, text);`,
    `ctx.executeTurn = function(text, fromQueue) { return executeTurn(ctx, text, fromQueue); };`,
    `Object.assign(ctx, { handleSlashCommand: (text) => handleSlashCommand(ctx, text) });`,
    `ctx.pickModel = (opts) => pickModel(ctx, opts);`,
    `ctx.foo = createHandler();`,
    `const handleSlashCommand = someFunction;`,
    `ctx.someOtherThing = bareFunction;`,
    `ctx.handleSlashCommand = function handleSlashCommand(text) { return handleSlashCommand(ctx, text); };`,
    { code: `ctx.handleSlashCommand = handleSlashCommand;`, filename: '/test/foo.test.ts' },
  ],

  invalid: [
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
    {
      code: `ctx.executeTurn = executeTurn;`,
      errors: [{ messageId: 'bareFunctionRef', data: { name: 'executeTurn' } }],
    },
    {
      code: `ctx.pickModel = pickModel;`,
      errors: [{ messageId: 'bareFunctionRef', data: { name: 'pickModel' } }],
    },
    {
      code: `ctx.connect = connect;`,
      errors: [{ messageId: 'bareFunctionRef', data: { name: 'connect' } }],
    },
    {
      code: `ctx.switchModel = switchModel;`,
      errors: [{ messageId: 'bareFunctionRef', data: { name: 'switchModel' } }],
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
