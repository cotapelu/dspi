function findTryFinallyBlock(node) {
  let current = node.parent;
  while (current) {
    if (current.type === 'TryStatement' && current.finalizer) {
      return current.finalizer;
    }
    current = current.parent;
  }
  return null;
}

function hasDismissInFinally(finallyBlock, panelVarName) {
  if (!finallyBlock) return false;

  function checkNode(n) {
    if (!n) return false;
    if (
      n.type === 'CallExpression' &&
      n.callee.type === 'Identifier' &&
      n.callee.name === 'dismissPanel'
    ) {
      if (panelVarName && n.arguments.length > 0) {
        const arg = n.arguments[0];
        if (arg.type === 'Identifier' && arg.name === panelVarName) return true;
        if (arg.type === 'Literal' && arg.value === true) return true;
      } else if (!panelVarName) {
        return true;
      }
    }
    for (const key of Object.keys(n)) {
      if (key === 'parent' || key === 'range' || key === 'loc') continue;
      const child = n[key];
      if (Array.isArray(child)) {
        if (child.some(checkNode)) return true;
      } else if (child && typeof child === 'object') {
        if (checkNode(child)) return true;
      }
    }
    return false;
  }

  return checkNode(finallyBlock);
}

function getVariableName(node) {
  const parent = node.parent;
  if (parent && parent.type === 'VariableDeclarator' && parent.id.type === 'Identifier') {
    return parent.id.name;
  }
  if (parent && parent.type === 'AwaitExpression' && parent.parent?.type === 'VariableDeclarator') {
    return parent.parent.id.type === 'Identifier' ? parent.parent.id.name : undefined;
  }
  return undefined;
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Ensure showPanel calls have corresponding dismissPanel in finally block',
      recommended: true,
    },
    schema: [],
    messages: {
      missingDismiss:
        'showPanel() must have a corresponding dismissPanel() in a finally block to prevent overlay leaks.',
      dismissNotInFinally: 'dismissPanel() should be in a finally block to guarantee cleanup.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee;
        if (callee.type !== 'Identifier' || callee.name !== 'showPanel') return;

        const filename = context.filename;
        if (filename.includes('/test/')) return;

        const panelVarName = getVariableName(node);
        const finallyBlock = findTryFinallyBlock(node);

        if (!finallyBlock) {
          context.report({
            node,
            messageId: 'missingDismiss',
          });
          return;
        }

        if (!hasDismissInFinally(finallyBlock, panelVarName)) {
          context.report({
            node,
            messageId: 'missingDismiss',
          });
        }
      },

      'CallExpression[callee.name="dismissPanel"]'(node) {
        const finallyBlock = findTryFinallyBlock(node);
        if (!finallyBlock) {
          context.report({
            node,
            messageId: 'dismissNotInFinally',
          });
        }
      },
    };
  },
};
