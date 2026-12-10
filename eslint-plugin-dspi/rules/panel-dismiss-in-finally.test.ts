import { RuleTester } from 'eslint';
import rule from './panel-dismiss-in-finally.ts';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
});

tester.run('panel-dismiss-in-finally', rule, {
  valid: [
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
    { code: `showPanel(panel);`, filename: '/test/foo.test.ts' },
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
  ],

  invalid: [
    {
      code: `showPanel(panel);`,
      errors: [{ messageId: 'missingDismiss' }],
    },
    {
      code: `
      try {
        showPanel(panel);
      } catch (e) {
        handleError(e);
      }
      `,
      errors: [{ messageId: 'missingDismiss' }],
    },
    {
      code: `
      try {
        showPanel(panel);
      } finally {
        cleanup();
      }
      `,
      errors: [{ messageId: 'missingDismiss' }],
    },
    {
      code: `
      try {
        const handle = showPanel(panel);
      } finally {
        dismissPanel(otherHandle);
      }
      `,
      errors: [{ messageId: 'missingDismiss' }],
    },
    {
      code: `
      try {
        const handle = showPanel(panel);
      } finally {
      }
      dismissPanel(handle);
      `,
      errors: [{ messageId: 'missingDismiss' }, { messageId: 'dismissNotInFinally' }],
    },
    {
      code: `
      try {
        const h1 = showPanel(p1);
        const h2 = showPanel(p2);
      } finally {
        dismissPanel(h1);
      }
      `,
      errors: [{ messageId: 'missingDismiss' }],
    },
  ],
});
