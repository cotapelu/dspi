import { describe, expect, it, vi } from 'vitest';
import { isEmptyManifest, manifestEventNames } from '../src/runtime/hook-manifest.ts';
import { HookHost } from '../src/runtime/hook-host.ts';
import type { HookManifest } from '../src/runtime/hook-manifest.ts';
import type { Context } from '@deepseek-ai/cordis';

/** A context stub exposing only what the host touches. */
function fakeContext(overrides: Record<string, unknown> = {}) {
  const listeners: { name: string; handler: unknown }[] = [];
  const provided: Record<string, unknown> = {};
  const registered: string[] = [];
  const ctx = {
    fiber: { state: 2 },
    logger: { warn: vi.fn(), info: vi.fn() },
    on(name: string, handler: unknown) {
      listeners.push({ name, handler });
      return () => {
        const index = listeners.findIndex((entry) => entry.name === name);
        if (index >= 0) listeners.splice(index, 1);
      };
    },
    provide(key: string, value: unknown) {
      provided[key] = value;
    },
    set(key: string, value: unknown) {
      provided[key] = value;
    },
    tools: {
      register(tool: { name: string }) {
        registered.push(`tools.${tool.name}`);
        return () => {
          const index = registered.indexOf(`tools.${tool.name}`);
          if (index >= 0) registered.splice(index, 1);
        };
      },
    },
    systemPrompt: {
      section(section: { name: string }) {
        const key = `systemPrompt.section.${section.name}`;
        registered.push(key);
        return () => {
          const index = registered.indexOf(key);
          if (index >= 0) registered.splice(index, 1);
        };
      },
      context(context: { name: string }) {
        const key = `systemPrompt.context.${context.name}`;
        registered.push(key);
        return () => {
          const index = registered.indexOf(key);
          if (index >= 0) registered.splice(index, 1);
        };
      },
    },
    subagents: {
      registerProvider(provider: { name: string }) {
        registered.push(`subagents.${provider.name}`);
        return () => {};
      },
    },
    actionCards: {
      register(card: { action: string }) {
        registered.push(`actionCards.${card.action}`);
        return () => {};
      },
    },
    sessionProjections: {
      register(projection: { key: string }) {
        registered.push(`sessionProjections.${projection.key}`);
        return Promise.resolve({ unregister: vi.fn() });
      },
    },
    ...overrides,
  };
  // The stub deliberately implements a narrow slice; the cast stands in
  // for the 70+ cordis members the host never touches.
  return { ctx: ctx as unknown as Context, listeners, provided, registered };
}

describe('isEmptyManifest', () => {
  it('reports an empty manifest as empty', () => {
    expect(isEmptyManifest({})).toBe(true);
    expect(isEmptyManifest({ on: {}, tools: [] })).toBe(true);
  });

  it('treats the raw-context escape hatch as content', () => {
    // `{}` alone is empty, but asking for the raw context is a real request.
    expect(isEmptyManifest({ ctx: {} as never })).toBe(false);
  });

  it('sees any declared group as content', () => {
    expect(isEmptyManifest({ on: { 'agent/status': vi.fn() as never } })).toBe(false);
    expect(isEmptyManifest({ tools: [] })).toBe(true);
    expect(isEmptyManifest({ services: { mySvc: 1 } as never })).toBe(false);
  });
});

describe('manifestEventNames', () => {
  it('lists nothing when no listeners are declared', () => {
    expect(manifestEventNames({})).toEqual([]);
  });

  it('lists declared events in declaration order', () => {
    const manifest: HookManifest = {
      on: { 'agent/status': vi.fn() as never, 'agent/pre-step': vi.fn() as never },
    };
    expect(manifestEventNames(manifest)).toEqual(['agent/status', 'agent/pre-step']);
  });
});

describe('HookHost listeners', () => {
  it('registers every declared listener and reports them on the grant', () => {
    const { ctx, listeners } = fakeContext();
    const host = new HookHost(ctx);
    const grant = host.grant('p', {
      on: { 'agent/status': vi.fn() as never, 'session/event': vi.fn() as never },
    });
    expect(listeners.map((entry) => entry.name)).toEqual(['agent/status', 'session/event']);
    expect(grant.listeners).toEqual(['agent/status', 'session/event']);
  });

  it('unregisters exactly what it registered, leaving other listeners alone', () => {
    const { ctx, listeners } = fakeContext();
    const host = new HookHost(ctx);
    const mine = host.grant('mine', { on: { 'agent/status': vi.fn() as never } });
    const theirs = vi.fn();
    const off = (ctx as unknown as { on: (n: string, h: unknown) => () => void }).on(
      'agent/status',
      theirs,
    );
    expect(listeners.filter((entry) => entry.name === 'agent/status')).toHaveLength(2);
    mine.dispose();
    expect(listeners.filter((entry) => entry.name === 'agent/status')).toHaveLength(1);
    off();
    expect(listeners).toHaveLength(0);
  });

  it('dispose is idempotent, so a plugin may call it twice safely', () => {
    const { ctx, listeners } = fakeContext();
    const host = new HookHost(ctx);
    const grant = host.grant('p', { on: { 'agent/status': vi.fn() as never } });
    grant.dispose();
    grant.dispose();
    expect(listeners).toHaveLength(0);
  });
});

describe('HookHost command registration', () => {
  it('registers the definition, not just its name', () => {
    // Regression guard: the manifest once declared `CommandDescriptor` (no
    // `handler`) and `wireCommands` only recorded the name, so a plugin could
    // declare a command that never ran. Both halves are checked here.
    const register = vi.fn((_def: unknown) => vi.fn());
    const { ctx, registered } = fakeContext({ commands: { register } });
    const host = new HookHost(ctx);
    const handler = vi.fn();
    const grant = host.grant('p', {
      commands: [{ name: 'vibe', description: 'Vibe things', handler } as never],
    });
    expect(register).toHaveBeenCalledOnce();
    expect(register.mock.calls[0][0]).toMatchObject({ name: 'vibe', handler });
    expect(registered).toEqual([]);
    expect(grant.registrations).toEqual(['commands.vibe']);
  });

  it('undoes the registration when the grant is revoked', () => {
    const off = vi.fn();
    const register = vi.fn(() => off);
    const { ctx } = fakeContext({ commands: { register } });
    const host = new HookHost(ctx);
    const grant = host.grant('p', {
      commands: [{ name: 'vibe', description: 'd', handler: vi.fn() } as never],
    });
    expect(off).not.toHaveBeenCalled();
    grant.dispose();
    expect(off).toHaveBeenCalledOnce();
  });
});

describe('HookHost prompt variables', () => {
  it('registers each variable resolver and undoes it', () => {
    const variable = vi.fn((_name: string, _resolve: unknown) => vi.fn());
    const { ctx, registered } = fakeContext({
      systemPrompt: { section: () => vi.fn(), context: () => vi.fn(), variable },
    });
    const host = new HookHost(ctx);
    const resolve = () => 'value';
    const grant = host.grant('p', { variables: [{ name: 'my_var', resolve }] });
    expect(variable).toHaveBeenCalledOnce();
    expect(variable.mock.calls[0][0]).toBe('my_var');
    expect(variable.mock.calls[0][1]).toBe(resolve);
    expect(grant.registrations).toEqual(['systemPrompt.variable.my_var']);
    expect(registered).toEqual([]);
  });
});

describe('HookHost registries', () => {
  it('wires tools, sections, providers, cards and projections', () => {
    const { ctx, registered } = fakeContext();
    const host = new HookHost(ctx);
    const grant = host.grant('p', {
      tools: [
        {
          name: 'vibe-check',
          output: { schema: {}, render: () => '' },
          execute: async () => ({}),
        } as never,
      ],
      sections: [{ name: 'my-section' } as never],
      contexts: [{ name: 'my-context', resolve: async () => [] } as never],
      providers: [{ name: 'my-provider' } as never],
      cards: [{ action: 'vibe-apply' } as never],
      projections: [
        { key: 'mine', init: () => ({}), apply: (s: unknown) => s, stateVersion: 1 } as never,
      ],
    });
    // The order is the host's own wiring order: listeners, tools, prompt sections,
    // prompt contexts, projections, providers, cards, then service registrations.
    expect(registered).toEqual([
      'tools.vibe-check',
      'systemPrompt.section.my-section',
      'systemPrompt.context.my-context',
      'sessionProjections.mine',
      'subagents.my-provider',
      'actionCards.vibe-apply',
    ]);
    expect(grant.registrations).toHaveLength(6);
  });

  it('undoes registrations in reverse order on dispose', () => {
    const { ctx, registered } = fakeContext();
    const host = new HookHost(ctx);
    const grant = host.grant('p', {
      sections: [{ name: 'first' } as never],
      contexts: [{ name: 'second', resolve: async () => [] } as never],
    });
    expect(registered).toEqual(['systemPrompt.section.first', 'systemPrompt.context.second']);
    grant.dispose();
    expect(registered).toEqual([]);
  });

  it('writes service registrations onto the context table', () => {
    const { ctx, provided } = fakeContext();
    const host = new HookHost(ctx);
    // `HookServices` only accepts keys DSH actually declares, so the cast
    // stands in for a key this build does not have — the type still refuses a
    // typo'd key at the declaration site.
    host.grant('p', { services: { myThing: { value: 42 } } as never });
    expect(provided.myThing).toEqual({ value: 42 });
  });
});

describe('HookHost audit', () => {
  it('records the events and registrations each grant holds', () => {
    const { ctx } = fakeContext();
    const host = new HookHost(ctx);
    host.grant('p', {
      on: { 'agent/status': vi.fn() as never },
      tools: [
        { name: 't', output: { schema: {}, render: () => '' }, execute: async () => ({}) } as never,
      ],
    });
    const row = host.auditTrail()[0];
    expect(row.id).toBe('p');
    expect(row.events).toEqual(['agent/status']);
    expect(row.registrations).toEqual(['tools.t']);
    expect(row.rawContext).toBe(false);
  });

  it('flags the raw-context escape hatch as granted', () => {
    const { ctx } = fakeContext();
    const host = new HookHost(ctx);
    host.grant('p', { ctx: ctx });
    expect(host.auditTrail()[0].rawContext).toBe(true);
  });
});

describe('HookHost identity', () => {
  it('refuses a second live grant for the same id', () => {
    const { ctx } = fakeContext();
    const host = new HookHost(ctx);
    host.grant('p', {});
    expect(() => host.grant('p', {})).toThrow(/already exists/);
  });

  it('allows re-granting after revocation', () => {
    const { ctx, listeners } = fakeContext();
    const host = new HookHost(ctx);
    host.grant('p', { on: { 'agent/status': vi.fn() as never } });
    host.revoke('p');
    expect(host.has('p')).toBe(false);
    host.grant('p', { on: { 'agent/status': vi.fn() as never } });
    expect(host.has('p')).toBe(true);
    expect(listeners).toHaveLength(1);
  });

  it('revoking an unknown id is a no-op', () => {
    const { ctx } = fakeContext();
    const host = new HookHost(ctx);
    expect(() => host.revoke('nope')).not.toThrow();
    expect(host.has('nope')).toBe(false);
  });

  it('dispose revokes every grant', () => {
    const { ctx, listeners } = fakeContext();
    const host = new HookHost(ctx);
    host.grant('a', { on: { 'agent/status': vi.fn() as never } });
    host.grant('b', { on: { 'session/event': vi.fn() as never } });
    host.dispose();
    expect(listeners).toHaveLength(0);
    expect(host.auditTrail()).toEqual([]);
  });
});

describe('HookHost failure containment', () => {
  it('undoes the partial grant when a field cannot be wired', () => {
    const { ctx, listeners, registered } = fakeContext({
      tools: {
        register() {
          throw new Error('tool registration refused');
        },
      },
    });
    const host = new HookHost(ctx);
    expect(() =>
      host.grant('p', {
        on: { 'agent/status': vi.fn() as never },
        sections: [{ name: 'ok' } as never],
        tools: [
          {
            name: 'bad',
            output: { schema: {}, render: () => '' },
            execute: async () => ({}),
          } as never,
        ],
      }),
    ).toThrow(/tool registration refused/);
    // Nothing survives: the listeners and the section registered before the
    // failure are gone, and no grant is left behind.
    expect(listeners).toHaveLength(0);
    expect(registered).toEqual([]);
    expect(host.has('p')).toBe(false);
    expect(host.auditTrail()).toEqual([]);
  });

  it('contains a failing disposer so the rest still unwind', () => {
    const badDispose = vi.fn(() => {
      throw new Error('dispose failed');
    });
    const goodDispose = vi.fn();
    const { ctx } = fakeContext({
      // The first registry throws on release; the second must still run.
      systemPrompt: {
        section: () => badDispose,
        context: () => goodDispose,
      },
    });
    const host = new HookHost(ctx);
    const grant = host.grant('p', {
      sections: [{ name: 'bad' } as never],
      contexts: [{ name: 'good', resolve: async () => [] } as never],
    });
    expect(() => grant.dispose()).not.toThrow();
    expect(badDispose).toHaveBeenCalledOnce();
    expect(goodDispose).toHaveBeenCalledOnce();
  });
});

describe('HookHost deferred services', () => {
  it('names the missing service instead of leaking cordis inject error', () => {
    // Regression: `ctx.systemPrompt` on a context that has not injected it
    // throws "cannot get property systemPrompt without inject", which names the
    // *reading* call site rather than what the grant needed.
    const { ctx } = fakeContext();
    // Strip the service entirely, as a pre-mount context presents it.
    delete (ctx as unknown as { systemPrompt?: unknown }).systemPrompt;
    const host = new HookHost(ctx);
    expect(() =>
      host.grant('p', { contexts: [{ name: 'c', order: 1, text: '' } as never] }),
    ).toThrow(/needs the "systemPrompt" service/);
    expect(host.has('p')).toBe(false);
  });
});
