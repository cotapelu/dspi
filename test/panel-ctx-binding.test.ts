import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  openScopedModelsPicker,
  openConfigSelector,
  openTrustSelector,
  openTreeSelector,
  openImportSession,
  reloadResources,
} from '../src/interactive-mode/ui-panels.ts';

/**
 * Regression tests for the panel-opener `ctx` binding.
 *
 * Every opener in `ui-panels.ts` takes `ctx` as its FIRST PARAMETER — it is
 * never `this`. Assigning a bare reference onto ctx (the
 * `Object.assign(ctx, { openScopedModelsPicker: openScopedModelsPickerPanel })`
 * shape) invokes it with zero arguments, so `ctx.runtime` throws "Cannot read
 * properties of undefined" and the unhandled rejection takes the whole TUI
 * down. The orchestrator must wrap each opener in a closure that forwards ctx,
 * exactly like `showPanel`/`dismissPanel`/`pickModel` already do.
 */

/** A ctx whose every member is a spy, so a missing member fails loudly. */
function spyCtx(overrides: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push(`${name}(${JSON.stringify(args)})`);
    };
  const base: any = new Proxy(
    {},
    {
      get(target, prop) {
        const p = String(prop);
        if (p in target) return (target as any)[p];
        return record(p);
      },
      set(target, prop, value) {
        (target as any)[prop] = value;
        return true;
      },
    }
  );
  const ctx: any = Object.assign(base, {
    sentinel: 'ctx-was-received',
    options: { cwd: '/tmp' },
    selecting: false,
    runtime: {
      authProviders: () => [],
      session: undefined,
      ctx: { get: () => undefined },
    },
    ...overrides,
  });
  return { ctx, calls };
}

test('each panel opener works when handed the ctx argument', async () => {
  for (const opener of [
    openScopedModelsPicker,
    openConfigSelector,
    openTrustSelector,
    openTreeSelector,
    openImportSession,
    reloadResources,
  ]) {
    const { ctx, calls } = spyCtx();
    await opener(ctx);
    // Each opener either reports through ctx.add (a row / "not available yet"
    // notice) or pushes its picker with ctx.showPanel — both prove the ctx
    // argument reached the panel function instead of being undefined.
    assert.ok(
      calls.length > 0 &&
        (calls.some((c) => c.startsWith('add(')) || calls.some((c) => c.startsWith('showPanel('))),
      `${opener.name} never used the ctx it was handed (no add/showPanel call)`
    );
  }
});

test('a bare panel-opener reference crashes on the missing ctx argument', async () => {
  // The exact shape the regression shipped: the module function lifted onto
  // ctx without a forwarding closure, then invoked as `ctx.opener()`.
  await assert.rejects(
    () => (openScopedModelsPicker as any)(),
    /Cannot read properties of undefined/,
    'bare reference no longer crashes — the handler must have grown its own guard'
  );
});

test('ui-runtime.ts forwards ctx to every panel opener in its wiring block', () => {
  const source = readFileSync(
    new URL('../src/interactive-mode/ui-runtime.ts', import.meta.url),
    'utf8'
  );
  // Anchor on the panel block specifically: ui-runtime.ts has several Object.assign
  // blocks, and an earlier one holds unrelated assignments.
  const anchor = source.indexOf('openScopedModelsPicker: () =>');
  assert.ok(anchor !== -1, 'the panel-opener wiring block disappeared from ui.ts');
  const start = source.lastIndexOf('Object.assign(ctx, {', anchor);
  const end = source.indexOf('});', anchor);
  assert.ok(start !== -1 && end !== -1 && start < end, 'could not bound the wiring block');
  const wiring = source.slice(start, end);

  // Every opener the block hands out must be wrapped so ctx reaches the panel
  // function; a bare `<name>: <name>Panel` assignment is the bug itself.
  const PANEL_OPENERS = [
    'openThemePicker',
    'openThinkingSelector',
    'openScopedModelsPicker',
    'openConfigSelector',
    'openTrustSelector',
    'openTreeSelector',
    'openImportSession',
    'reloadResources',
    'openLoopPanel',
    'openSessionPicker',
    'openSessionActionPicker',
    'openTodoPanel',
    'openSubagentPanel',
    'openShowImagesSelector',
    'openSettingsSubmenu',
  ];
  const handedOut = [...wiring.matchAll(/^\s+(\w+):/gm)]
    .map((m) => m[1])
    .filter((name) => PANEL_OPENERS.includes(name));
  assert.ok(
    handedOut.length >= 8,
    `expected the eight panel openers in the wiring block, found ${handedOut.length}`
  );
  for (const name of handedOut) {
    assert.ok(
      new RegExp(`${name}:\\s*\\([^)]*\\)\\s*=>`).test(wiring),
      `${name} is still assigned a bare reference — wrap it so ctx is forwarded`
    );
    assert.ok(
      new RegExp(`${name}Panel\\(ctx`).test(wiring),
      `${name} must forward ctx when it calls its panel function`
    );
  }
});

test('no ctx-taking function is handed to ctx as a bare reference anywhere in ui-runtime.ts', () => {
  const source = readFileSync(
    new URL('../src/interactive-mode/ui-runtime.ts', import.meta.url),
    'utf8'
  );
  const lines = source.split('\n');

  // Every non-type imported binding name (post-alias). Anything from this set
  // that appears as a shorthand/`name:` value inside an Object.assign(ctx, …)
  // block is a candidate for the bug class: it is lifted out of its module and
  // then invoked as a ctx method with no argument forwarding.
  const imported = new Set<string>();
  for (const m of source.matchAll(/^import\s+(?:type\s+)?\{([^}]*)\}\s+from/gm)) {
    for (const part of m[1].split(',')) {
      const token = part.trim().replace(/^type\s+/, '');
      if (!token) continue;
      const aliased = token.match(/\bas\s+(\w+)$/);
      imported.add(aliased ? aliased[1] : (token.match(/^\w+/)?.[0] ?? ''));
    }
  }

  // Bare references that are legitimately safe: constructor references are
  // invoked with `new ctx.X(…)`, so their own parameter list is irrelevant, and
  // the two external-editor helpers take no ctx argument at all.
  const safeAsBareReference = new Set([
    'AssistantMessageComponent',
    'ToolRow',
    'BashExecutionComponent',
    'CompactionSummaryMessageComponent',
    'BranchSummaryMessageComponent',
    'editorCommand',
    'editInExternalEditor',
    'mermaidMode',
    'markdownTheme',
    'mermaidTransformer',
  ]);

  const offenders: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes('Object.assign(ctx, {')) continue;
    let depth = 0;
    for (let j = i; j < lines.length; j++) {
      depth += (lines[j].match(/[{(]/g) ?? []).length - (lines[j].match(/[})]/g) ?? []).length;
      const stripped = lines[j].replace(/^\s*Object\.assign\(ctx,\s*\{/, '');
      for (const m of stripped.matchAll(/(?:^|,)\s*(\w+)\s*(?=,|$)/gm)) {
        const name = m[1];
        if (imported.has(name) && !safeAsBareReference.has(name))
          offenders.push(`${name} (line ${j + 1})`);
      }
      if (j > i && depth === 0) break;
    }
  }
  assert.deepEqual(
    offenders,
    [],
    'bare references handed to ctx — wrap them so ctx is forwarded as an argument'
  );
});
