import noSyncIoInAsync from './rules/no-sync-io-in-async.ts';
import panelDismissInFinally from './rules/panel-dismiss-in-finally.ts';
import ctxFunctionWrapper from './rules/ctx-function-wrapper.ts';

export const rules = {
  'no-sync-io-in-async': noSyncIoInAsync,
  'panel-dismiss-in-finally': panelDismissInFinally,
  'ctx-function-wrapper': ctxFunctionWrapper,
};

export const configs = {
  recommended: {
    plugins: {
      lazydsh: {
        rules,
      },
    },
    rules: {
      'lazydsh/no-sync-io-in-async': 'error',
      'lazydsh/panel-dismiss-in-finally': 'error',
      'lazydsh/ctx-function-wrapper': 'error',
    },
  },
};

export default {
  rules,
  configs,
};
