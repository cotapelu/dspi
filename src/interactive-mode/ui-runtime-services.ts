/**
 * Runtime services for the TUI, extracted from `runUI` in `ui.ts`.
 *
 * These are the closures the orchestrator used to own: state updates, the
 * transcript `add`, the queue, the ask serialization, and credential notices.
 * They read the shared context (`ctx`) exactly like the extracted flow modules
 * do, so `runUI` keeps only wiring while every behavior stays testable.
 */

import type { CredentialSource } from '../runtime/contract.ts';
import { preferencesPath, saveModel } from '../runtime/preferences.ts';
import { formatLoopStatus } from '../runtime/loop-mode.ts';
import { Autocomplete } from './autocomplete.ts';
import { extensionWidgets } from './extensions.ts';
import { Notification, QueuedMessage } from './presentation.ts';
import { AssistantMessageComponent } from './components/assistant-message.ts';
import { UserMessageComponent } from './components/user-message.ts';
import { safeText } from './theme.ts';
import { safeRead, displayDirectory } from './ui-helpers.ts';
import type { UIContext } from './ui-types.ts';

/** Services the orchestrator wires onto the context. */
export interface RuntimeServices {
  update: () => void;
  refreshStats: () => Promise<void>;
  runBusy: (action: () => Promise<unknown>, label?: string) => Promise<void>;
  add: (
    label: string,
    text?: unknown,
    stop?: 'aborted' | 'length' | 'error',
    reasoning?: string
  ) => void;
  clearQueue: () => number;
  enqueue: (text: string) => void;
  drainQueue: () => void;
  ask: (message: string, signal?: AbortSignal) => Promise<string | null>;
  drainAskQueue: () => void;
  persistSelection: () => Promise<void>;
  announceCredentialSource: (provider: string, source: CredentialSource) => void;
  probeCredentialSource: (provider: string) => Promise<void>;
  refreshSkillCommands: () => Promise<void>;
  setAutocomplete: () => void;
}

export interface RuntimeServiceDeps {
  ctx: UIContext;
  footerSession: () => ReturnType<UIContext['footerSession']>;
  ensureFooter: () => ReturnType<UIContext['ensureFooter']>;
  markdownTheme: UIContext['markdownTheme'];
  mermaidTransformer: UIContext['mermaidTransformer'];
}

type Services = RuntimeServices;

/**
 * Build the state/queue/transcript services. Every function reads through
 * `deps.ctx`, which the orchestrator keeps aliased to the shared state.
 */
export function createRuntimeServices(deps: RuntimeServiceDeps): Services {
  const queueFns = createQueueServices(deps);
  const askFns = createAskServices(deps);
  const add = makeAdd(deps);
  return {
    update: (): void => refreshChrome(deps),
    refreshStats: (): Promise<void> => refreshStats(deps),
    runBusy: async (action, label = 'Error'): Promise<void> => {
      deps.ctx.st.busyDepth += 1;
      refreshChrome(deps);
      try {
        await action();
      } catch (error) {
        add(label, error instanceof Error ? error.message : String(error));
      } finally {
        // Depth, not a boolean: a command that finishes while another holds
        // the gate must not reopen submission underneath it.
        deps.ctx.st.busyDepth = Math.max(0, deps.ctx.st.busyDepth - 1);
        refreshChrome(deps);
      }
    },
    add,
    clearQueue: queueFns.clearQueue,
    enqueue: queueFns.enqueue,
    drainQueue: queueFns.drainQueue,
    ask: askFns.ask,
    drainAskQueue: askFns.drainAskQueue,
    persistSelection: async (): Promise<void> => {
      const selection = deps.ctx.runtime.selection();
      if (selection) await saveModel(preferencesPath(deps.ctx.options.dshHome), selection);
    },
    announceCredentialSource: makeAnnounceCredentialSource(deps.ctx, add),
    probeCredentialSource: async (provider: string): Promise<void> => {
      try {
        makeAnnounceCredentialSource(deps.ctx, add)(
          provider,
          await deps.ctx.runtime.credentialSource(provider)
        );
      } catch {
        // An auth-source probe must never interrupt the UI.
      }
    },
    refreshSkillCommands: (): Promise<void> => refreshSkillCommands(deps),
    setAutocomplete: (): void => setAutocomplete(deps),
  };
}

/** Queue lifecycle: enqueue appends a card; drain submits one per idle turn. */
function createQueueServices(deps: RuntimeServiceDeps): {
  clearQueue: () => number;
  enqueue: (text: string) => void;
  drainQueue: () => void;
} {
  const ctx = deps.ctx;
  const update = (): void => refreshChrome(deps);
  return {
    clearQueue(): number {
      const count = ctx.queue.length;
      for (const item of ctx.queue) ctx.queueView.removeChild(item.view);
      ctx.queue.length = 0;
      if (count && !ctx.st.closing) update();
      return count;
    },
    enqueue(text: string): void {
      ctx.editor.addToHistory(text);
      ctx.editor.setText('');
      const view = new QueuedMessage(text);
      ctx.queue.push({ text, view });
      ctx.queueView.addChild(view);
      ctx.scroll.scrollToEnd();
      update();
    },
    drainQueue(): void {
      if (
        ctx.st.closing ||
        ctx.st.running ||
        ctx.st.stopping ||
        ctx.st.decision ||
        !ctx.queue.length
      )
        return;
      const next = ctx.queue.shift()!;
      ctx.queueView.removeChild(next.view);
      ctx.st.submittingQueued = true;
      try {
        ctx.editor.onSubmit?.(next.text);
      } finally {
        ctx.st.submittingQueued = false;
      }
      update();
    },
  };
}

/**
 * Prompt the user for one line of text. Prompts are serialized: a question
 * that arrives while another is open waits for it to settle instead of
 * failing, so racing commands cannot reject their callers.
 */
function createAskServices(deps: RuntimeServiceDeps): {
  ask: (message: string, signal?: AbortSignal) => Promise<string | null>;
  drainAskQueue: () => void;
} {
  const ctx = deps.ctx;
  const update = (): void => refreshChrome(deps);
  const add = makeAdd(deps);

  function drainAskQueue(): void {
    if (ctx.st.decision !== undefined || ctx.st.askQueue.length === 0) return;
    if (ctx.st.closing) {
      for (const pending of ctx.st.askQueue.splice(0)) pending.resolve(null);
      return;
    }
    const pending = ctx.st.askQueue.shift()!;
    if (pending.signal?.aborted) {
      pending.resolve(null);
      drainAskQueue();
      return;
    }
    add('Input', pending.message);
    ctx.editor.setText('');
    let settled = false;
    const settle = (value: string | null): void => {
      if (settled) return;
      settled = true;
      pending.signal?.removeEventListener('abort', abort);
      ctx.st.decision = undefined;
      ctx.editor.setText('');
      update();
      pending.resolve(value);
      drainAskQueue();
    };
    const abort = (): void => settle(null);
    ctx.st.decision = settle;
    pending.signal?.addEventListener('abort', abort, { once: true });
    update();
  }

  return {
    ask(message: string, signal?: AbortSignal): Promise<string | null> {
      if (ctx.st.closing || signal?.aborted) return Promise.resolve(null);
      return new Promise<string | null>((resolve) => {
        ctx.st.askQueue.push({ message, signal, resolve });
        drainAskQueue();
      });
    },
    drainAskQueue,
  };
}

function makeAnnounceCredentialSource(
  ctx: UIContext,
  add: (label: string, text?: unknown) => void
): (provider: string, source: CredentialSource) => void {
  return (provider, source) => {
    if (source.kind !== 'environment') {
      ctx.st.announcedAuth.delete(provider);
      return;
    }
    if (ctx.st.announcedAuth.has(provider)) return;
    ctx.st.announcedAuth.add(provider);
    add('Credentials', `Using ${source.label} for ${provider}. Unset it to switch.`);
  };
}

async function refreshStats(deps: RuntimeServiceDeps): Promise<void> {
  const ctx = deps.ctx;
  const sessionId = ctx.runtime.session?.id;
  try {
    const next = await ctx.runtime.stats();
    if (ctx.runtime.session?.id === sessionId && !ctx.st.closing) {
      ctx.st.stats = next;
      ctx.footerDataProvider.setCwd(ctx.options.cwd);
      const footer = deps.ensureFooter();
      footer.setSession(deps.footerSession());
      footer.invalidate();
      refreshChrome(deps);
    }
  } catch {
    if (ctx.runtime.session?.id === sessionId && !ctx.st.closing) {
      ctx.st.stats = undefined;
      refreshChrome(deps);
    }
  }
}

function setAutocomplete(deps: RuntimeServiceDeps): void {
  const ctx = deps.ctx;
  ctx.editor.setAutocompleteProvider(
    new Autocomplete(ctx.st.commands, ctx.options.cwd, (query, signal) =>
      ctx.runtime.session ? ctx.runtime.references(query, signal) : Promise.resolve([])
    )
  );
}

async function refreshSkillCommands(deps: RuntimeServiceDeps): Promise<void> {
  const ctx = deps.ctx;
  if (!ctx.runtime.session) return;
  try {
    const items = await ctx.runtime.references('skill:', new AbortController().signal);
    const skillCommands = items
      .filter(
        (item): item is { value: string; label: string; description?: string } =>
          item.value.startsWith('/') && item.label.startsWith('@skill:')
      )
      .map((item) => ({
        name: 'skill:' + item.value.slice(1),
        description: item.description ?? '',
        argumentHint: undefined,
      }));
    if (skillCommands.length === 0) return;
    const existingNames = new Set(ctx.st.commands.map((c) => c.name));
    const newCommands = skillCommands.filter((c) => !existingNames.has(c.name));
    if (newCommands.length === 0) return;
    ctx.st.commands = [...ctx.st.commands, ...newCommands].sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    setAutocomplete(deps);
  } catch {
    // Ignore errors - skills are optional
  }
}

/** The status-bar refresh: program status, widgets, loop/vibe lines, editor gate. */
function refreshChrome(deps: RuntimeServiceDeps): void {
  const { ctx } = deps;
  updateProgramStatus(ctx);
  updateExtensionWidgetStatuses(ctx);
  updateRuntimeStatusLines(ctx);
  ctx.editor.disableSubmit =
    (ctx.st.starting || ctx.st.startupFailed || ctx.st.stopping) && !ctx.st.decision;
  ctx.tui.requestRender();
}

function updateProgramStatus(ctx: UIContext): void {
  const directory = ctx.st.stats?.session?.directory ?? ctx.options.cwd;
  const shownDirectory = displayDirectory(directory);
  const queued = ctx.queue.length ? ` · ${ctx.queue.length} queued` : '';
  const routeLine = `${ctx.st.route.provider}/${ctx.st.route.model ?? 'no model'} · ${shownDirectory}${queued}`;
  if (ctx.st.running) {
    ctx.programStatus.working();
    return;
  }
  if (ctx.queue.length > 0)
    ctx.statusContainer.show('idle', { message: `Ready · ${ctx.queue.length} queued` });
  ctx.programStatus.idle(routeLine);
}

function updateExtensionWidgetStatuses(ctx: UIContext): void {
  for (const widget of extensionWidgets.getAll()) {
    let text: string | undefined;
    try {
      text = widget.status?.();
    } catch {
      text = undefined;
    }
    if (text === undefined || text.trim() === '') {
      ctx.footerDataProvider.removeExtensionStatus(widget.id);
    } else {
      ctx.footerDataProvider.setExtensionStatus(widget.id, text);
    }
  }
}

function setFooterLine(ctx: UIContext, id: string, line: string | undefined): void {
  if (line === undefined || line.trim() === '') {
    ctx.footerDataProvider.removeExtensionStatus(id);
    return;
  }
  ctx.footerDataProvider.setExtensionStatus(id, line);
}

function updateRuntimeStatusLines(ctx: UIContext): void {
  const loopLine = safeRead(ctx.runtime, () => formatLoopStatus(ctx.runtime.loopStatus()));
  setFooterLine(ctx, 'dspi.loop', loopLine);
  const vibe = safeRead(ctx.runtime, () => {
    const status = ctx.runtime.vibeStatus();
    return status.enabled ? `🌈 Vibe (${status.level})` : undefined;
  });
  setFooterLine(ctx, 'dspi.vibe', vibe);
}

function makeAdd(
  deps: RuntimeServiceDeps
): (
  label: string,
  text?: unknown,
  stop?: 'aborted' | 'length' | 'error',
  reasoning?: string
) => void {
  const { ctx } = deps;
  return (label, text = '', stop, reasoning) => {
    if (label === 'You') {
      ctx.transcript.addChild(
        new UserMessageComponent(String(text), deps.markdownTheme, 1, [deps.mermaidTransformer])
      );
      ctx.tui.requestRender();
      return;
    }
    if (label === 'assistant') {
      // Final answers render as one assistant message: markdown text, OSC133
      // zone markers, the model's reasoning folded in above (hidden by
      // default, expanded with Ctrl+T), and the stop reason.
      ctx.transcript.addChild(
        new AssistantMessageComponent(
          {
            content: [
              ...(reasoning?.trim() ? [{ type: 'thinking' as const, thinking: reasoning }] : []),
              { type: 'text' as const, text: safeText(text) },
            ],
            ...(stop === undefined ? {} : { stopReason: stop }),
          },
          ctx.st.hideThinkingBlock,
          deps.markdownTheme,
          '✻ Thought',
          1,
          [deps.mermaidTransformer]
        )
      );
      ctx.tui.requestRender();
      return;
    }
    ctx.transcript.addChild(new Notification(label, text));
    ctx.tui.requestRender();
  };
}
