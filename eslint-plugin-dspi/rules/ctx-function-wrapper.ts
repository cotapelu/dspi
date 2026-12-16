/**
 * dspi/ctx-function-wrapper
 *
 * Hazard this guards: a function whose first parameter IS `ctx` assigned bare
 * onto the ctx object (`ctx.connect = connect`) shifts every caller argument
 * into the ctx slot. The fix is wrapping: `ctx.connect = (...a) => connect(ctx, ...a)`.
 *
 * Detection is signature-based, not just name-based: a bare identifier is only
 * a violation when the declaration we can see has `ctx` as its first parameter.
 * Local closures that already captured ctx (`function select(items) { return
 * selectFlow(ctx, items); }`) are correct bare and must not fire — that exact
 * false positive shipped with the first name-only version of this rule.
 * Imported identifiers cannot be resolved syntactically, so they are treated
 * conservatively as ctx-first (the documented `executeTurn` hazard).
 */
import type { Rule, VisitorObject } from 'oxlint/plugins-dev';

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
  'cancelTurn',
  'requestExit',
  'suspendToBackground',
  'cycleModel',
  'cycleThinking',
  'showPanel',
  'showPanelTracked',
  'dismissPanel',
  'panelHeight',
  'add',
  'runBusy',
]);

/** First parameter name of a resolvable function-ish declaration.
 * Returns '' when the declaration has no (identifiable) first parameter —
 * distinct from `undefined`, which means "declaration not found". */
function firstParamName(node) {
  if (!node) return '';
  const fn =
    node.type === 'FunctionDeclaration'
      ? node
      : (node.type === 'VariableDeclaration' || node.type === 'VariableDeclarator') &&
          node.init &&
          (node.init.type === 'ArrowFunctionExpression' || node.init.type === 'FunctionExpression')
        ? node.init
        : undefined;
  if (!fn || !fn.params || fn.params.length === 0) return '';
  const first = fn.params[0];
  if (first.type !== 'Identifier') return '';
  return first.name;
}

/** Resolve an identifier to a same-file declaration's first parameter name.
 * Memoized per file: the AST walk skips `parent`/`range`/`loc` keys, which are
 * cyclic or enormous and are not declarations. */
const resolutionCache = new Map();
function resolveLocalFirstParam(context, name) {
  const program = context.sourceCode?.ast;
  if (!program) return undefined;
  let cache = resolutionCache.get(program);
  if (!cache) {
    cache = new Map();
    resolutionCache.set(program, cache);
  }
  if (cache.has(name)) return cache.get(name);
  let found;
  const visit = (node) => {
    if (found !== undefined) return;
    if (!node || typeof node !== 'object') return;
    if (node.type === 'FunctionDeclaration' && node.id && node.id.name === name) {
      found = firstParamName(node);
      return;
    }
    if (node.type === 'VariableDeclarator' && node.id && node.id.type === 'Identifier') {
      if (node.id.name === name) {
        found = firstParamName(node);
        return;
      }
    }
    for (const key of Object.keys(node)) {
      if (key === 'parent' || key === 'range' || key === 'loc') continue;
      const value = node[key];
      if (Array.isArray(value)) {
        for (const child of value) if (child && typeof child.type === 'string') visit(child);
      } else if (value && typeof value.type === 'string') {
        visit(value);
      }
    }
  };
  visit(program);
  cache.set(name, found);
  return found;
}

/** True when assigning `name` bare onto ctx would shift arguments into ctx. */
function bareAssignmentIsHazardous(context, name) {
  const resolved = resolveLocalFirstParam(context, name);
  if (resolved !== undefined) return resolved === 'ctx';
  // Imported / unresolvable: treat as ctx-first (conservative — see file header).
  return true;
}

const rule: Rule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Ensure standalone functions assigned to ctx are wrapped to preserve `this`/ctx binding',
      recommended: true,
    },
    schema: [],
    messages: {
      bareFunctionRef:
        'Function "{{name}}" assigned to ctx takes ctx as its first parameter, so a bare reference shifts arguments into the ctx slot. Wrap it: `(...args) => fn(ctx, ...args)`.',
    },
  },
  create(context): VisitorObject {
    const filename = context.filename;
    // Tests wire ctx surfaces with bare references on purpose.
    if (filename && filename.includes('/test/')) return {};
    function check(nameProp, value) {
      if (!nameProp || nameProp.type !== 'Identifier') return;
      const keyName = nameProp.name;
      if (!CTX_FUNCTIONS_THAT_NEED_WRAPPING.has(keyName)) return;
      if (!value || value.type !== 'Identifier') return;
      if (bareAssignmentIsHazardous(context, value.name)) {
        context.report({
          node: value,
          messageId: 'bareFunctionRef',
          data: { name: keyName },
        });
      }
    }
    return {
      AssignmentExpression(node) {
        if (node.operator !== '=') return;
        if (node.left.type !== 'MemberExpression') return;
        if (node.left.object.type !== 'Identifier' || node.left.object.name !== 'ctx') return;
        check(node.left.property, node.right);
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
          check(prop.key, prop.value);
        }
      },
    };
  },
};

export default rule;
