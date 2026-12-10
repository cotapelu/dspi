const CTX_FUNCTIONS_THAT_NEED_WRAPPING = new Set([
  'handleSlashCommand',
  'executeTurn',
  'select',
  'footerSession',
  'pickModel',
  'pickProviderModel',
  'openThemePicker',
  'openThinkingSelector',
  'openSessionPicker',
  'openSessionActionPicker',
  'chooseResumeDirectory',
  'applyResume',
  'startNewConversation',
  'dequeueToEditor',
  'connect',
  'switchModel',
  'persistThemeSetting',
  'setAutocomplete',
  'delegateToTopPanel',
  'runBash',
  'signIn',
  'signOut',
  'toggleThinkingBlockVisibility',
  'openExternalEditor',
  'copyLastMessage',
  'copyWithSelection',
  'renderToText',
  'runAfterFirstPaint',
  'openInitialSession',
  'showPanel',
  'showPanelTracked',
  'dismissPanel',
  'panelHeight',
  'add',
  'runBusy',
]);

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Ensure standalone functions assigned to ctx are wrapped to preserve `this`/`ctx` binding',
      recommended: true,
    },
    schema: [],
    messages: {
      bareFunctionRef:
        'Function "{{name}}" assigned to ctx must be wrapped: `(...args) => fn(ctx, ...args)` to preserve ctx binding.',
    },
  },
  create(context) {
    return {
      AssignmentExpression(node) {
        if (node.operator !== '=') return;
        if (node.left.type !== 'MemberExpression') return;
        if (node.left.object.type !== 'Identifier' || node.left.object.name !== 'ctx') return;
        if (node.left.property.type !== 'Identifier') return;

        const propName = node.left.property.name;
        if (!CTX_FUNCTIONS_THAT_NEED_WRAPPING.has(propName)) return;

        const right = node.right;
        if (right.type === 'ArrowFunctionExpression' || right.type === 'FunctionExpression') {
          return;
        }
        if (right.type === 'CallExpression') {
          return;
        }

        if (right.type === 'Identifier') {
          context.report({
            node: right,
            messageId: 'bareFunctionRef',
            data: { name: propName },
          });
        }
      },

      CallExpression(node) {
        if (node.callee.type !== 'MemberExpression') return;
        if (node.callee.object.type !== 'Identifier' || node.callee.object.name !== 'Object')
          return;
        if (node.callee.property.type !== 'Identifier' || node.callee.property.name !== 'assign')
          return;
        if (node.arguments.length < 2) return;

        const secondArg = node.arguments[1];
        if (secondArg.type !== 'ObjectExpression') return;

        for (const prop of secondArg.properties) {
          if (prop.type !== 'Property') continue;
          if (prop.key.type !== 'Identifier') continue;

          const keyName = prop.key.name;
          if (!CTX_FUNCTIONS_THAT_NEED_WRAPPING.has(keyName)) continue;

          const value = prop.value;
          if (value.type === 'ArrowFunctionExpression' || value.type === 'FunctionExpression') {
            continue;
          }
          if (value.type === 'CallExpression') {
            continue;
          }

          if (value.type === 'Identifier') {
            context.report({
              node: value,
              messageId: 'bareFunctionRef',
              data: { name: keyName },
            });
          }
        }
      },
    };
  },
};
