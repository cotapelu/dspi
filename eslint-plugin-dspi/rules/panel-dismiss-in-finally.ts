import type { Rule, VisitorObject } from 'oxlint/plugins-dev';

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
      } else {
        // No argument (dismiss the top overlay) or the panel was not captured
        // in a variable: either shape closes the overlay that was opened.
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

/** True when `dismissPanel` is referenced anywhere inside this subtree. */
function containsDismissReference(root) {
  let found = false;
  const visit = (n) => {
    if (found || !n || typeof n !== 'object') return;
    if (n.type === 'Identifier' && n.name === 'dismissPanel') {
      found = true;
      return;
    }
    for (const key of Object.keys(n)) {
      if (key === 'parent' || key === 'range' || key === 'loc') continue;
      const value = n[key];
      if (Array.isArray(value)) {
        for (const child of value) if (child && typeof child.type === 'string') visit(child);
      } else if (value && typeof value.type === 'string') {
        visit(value);
      }
    }
  };
  visit(root);
  return found;
}

const rule: Rule = {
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
  create(context): VisitorObject {
    return {
      CallExpression(node) {
        const callee = node.callee;
        // Both call shapes open an overlay: the module-level `showPanel(x)`
        // and the ctx surface `ctx.showPanel(x)` / `this.showPanel(x)` used
        // by every extracted panel opener in ui-panels.ts.
        const calleeName =
          callee.type === 'Identifier'
            ? callee.name
            : callee.type === 'MemberExpression' && callee.property.type === 'Identifier'
              ? callee.property.name
              : undefined;
        if (calleeName !== 'showPanel') return;

        const filename = context.filename;
        if (filename.includes('/test/')) return;

        // The leak hazard is work AFTER showPanel that can throw while the
        // overlay stays up. When showPanel is the last statement in its block
        // and the component owns its dismissal (the `onCancel = dismissPanel`
        // wiring), there is no leak path — that is the codebase's standard
        // pattern (ui-panels.ts, show-changelog.ts) and must not fire.
        // Walk up to the statement container: the call's direct parent is the
        // ExpressionStatement, which carries no `.body`.
        let container = node.parent;
        while (
          container &&
          container.type !== 'BlockStatement' &&
          container.type !== 'Program' &&
          container.type !== 'SwitchCase'
        ) {
          container = container.parent;
        }
        if (!container || !Array.isArray(container.body)) return;
        // The call's parent may be an ExpressionStatement OR a declarator
        // (`const handle = showPanel(panel)`); walk up to whichever node's
        // parent is the container — that node is the statement.
        let statement = node;
        while (statement.parent && statement.parent !== container) statement = statement.parent;
        const index = container.body.indexOf(statement);
        if (index === -1) return;
        // A trailing `return` cannot leave an overlay up: there is no throwable
        // work between the panel and the function exit.
        const after = container.body.slice(index + 1);
        if (after.every((s) => s.type === 'ReturnStatement')) return;
        if (after.length === 0) return;

        // The dismissal may be wired anywhere in this scope: a following
        // try/finally (ui-callbacks.ts), the panel's onCancel/onSelect/onExit
        // handlers (ui-panels.ts), or the extension-UI wrapper object (ui.ts).
        // An enclosing try/finally is checked precisely (the right handle must
        // be dismissed); otherwise a dismissal path anywhere in the container
        // clears the hazard — only a scope with no dismissal at all leaks.
        const panelVarName = getVariableName(node);
        const finallyBlock = findTryFinallyBlock(node);
        if (finallyBlock) {
          if (!hasDismissInFinally(finallyBlock, panelVarName)) {
            context.report({
              node,
              messageId: 'missingDismiss',
            });
          }
          return;
        }
        if (containsDismissReference(container)) return;

        context.report({
          node,
          messageId: 'missingDismiss',
        });
      },

      'CallExpression[callee.name="dismissPanel"]'(node) {
        // Deferred cleanup: dismissPanel inside a callback (onCancel wiring)
        // runs when the user closes the panel — a `finally` cannot apply to
        // that shape, so only fire on direct statement flow.
        let current = node.parent;
        while (current) {
          if (
            current.type === 'ArrowFunctionExpression' ||
            current.type === 'FunctionExpression' ||
            current.type === 'FunctionDeclaration'
          ) {
            return;
          }
          if (current.type === 'TryStatement' || current.type === 'BlockStatement') {
            const finallyBlock = findTryFinallyBlock(node);
            if (finallyBlock) return;
            break;
          }
          current = current.parent;
        }
        context.report({
          node,
          messageId: 'dismissNotInFinally',
        });
      },
    };
  },
};

export default rule;
