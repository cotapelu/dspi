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
      dspi: {
        rules,
      },
    },
    rules: {
      'dspi/no-sync-io-in-async': 'error',
      'dspi/panel-dismiss-in-finally': 'error',
      'dspi/ctx-function-wrapper': 'error',
    },
  },
};

export default {
  meta: { name: 'dspi' },
  rules,
  configs,
};
