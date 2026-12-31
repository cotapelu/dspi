import { describe, expect, it, vi, beforeAll } from 'vitest';
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import type { Context } from '@deepseek-ai/cordis';
import type { ActivitySet } from '../src/runtime/activities.ts';
import { RuntimeAuth } from '../src/runtime/runtime-auth.ts';
import type { AuthHost } from '../src/runtime/runtime-auth.ts';

let authPromptDisplay: (
  params: Record<string, unknown>,
  providerLabel: string
) => Record<string, unknown>;
beforeAll(async () => {
  const mod = await vi.importActual<typeof import('../src/runtime/runtime-auth.ts')>(
    '../src/runtime/runtime-auth.ts'
  );
  authPromptDisplay = mod.authPromptDisplay;
});

function makeCtx(overrides: Record<string, any> = {}): Context {
  const get = vi.fn((key: string) => {
    if (key === 'credentials') return overrides.credentials;
    if (key === 'authorization') return overrides.authorization;
    if (key === 'llm') return overrides.llm;
    return undefined;
  });
  return {
    get,
    credentials: overrides.credentials ?? {
      set: vi.fn(),
      describe: vi.fn().mockResolvedValue({ configured: false }),
      unset: vi.fn(),
      deleteRecord: vi.fn(),
    },
    authorization: overrides.authorization ?? {
      list: vi.fn((): any[] => []),
      cancel: vi.fn(),
      begin: vi.fn(),
    },
    llm: overrides.llm ?? { listConfigurableProviders: vi.fn((): any[] => []) },
  } as any;
}

function makeAgentHandle(agent: any): AgentHandle {
  return { agent, dispose: vi.fn() } as unknown as AgentHandle;
}

function makeActivitySet(): ActivitySet {
  return {
    controllers: new Set(),
    abortAll: vi.fn(),
    add: vi.fn(),
    delete: vi.fn(),
  } as any;
}

function makeHost(overrides?: {
  ctx?: Context;
  callbacks?: AuthHost['callbacks'];
  agentHandle?: () => AgentHandle | undefined;
  activities?: ActivitySet;
}): AuthHost {
  const agent = makeAgent();
  const handle = makeAgentHandle(agent);
  return {
    ctx: overrides?.ctx ?? makeCtx(),
    options: { signal: undefined },
    callbacks: overrides?.callbacks ?? (() => ({})),
    agentHandle: overrides?.agentHandle ?? (() => handle),
    activities: overrides?.activities ?? makeActivitySet(),
  } as AuthHost;
}

function makeAgent(): any {
  return {
    session: { id: 'sess-1' },
    model: {
      current: vi.fn((): any => ({
        provider: 'deepseek-official',
        model: 'm-1',
        reasoningEffort: 'high',
      })),
    },
  };
}

describe('authPromptDisplay', () => {
  it('trims trailing colon from message', () => {
    const result = authPromptDisplay({ kind: 'secret', message: 'Enter API key:' }, 'DeepSeek');
    expect(result.message).toBe('Enter API key');
    expect(result.providerLabel).toBe('DeepSeek');
  });

  it('does not trim when no trailing colon', () => {
    const result = authPromptDisplay({ kind: 'select', message: 'Pick an option' }, 'OpenAI');
    expect(result.message).toBe('Pick an option');
  });

  it('relabels Codex method select', () => {
    const options = [
      { id: 'browser', label: 'Open a browser' },
      { id: 'device_code', label: 'Use a device code' },
    ];
    const result = authPromptDisplay(
      { kind: 'select', message: 'Select OpenAI Codex login method', options },
      'OpenAI'
    ) as {
      options: { id: string; label: string; description?: string }[];
      message: string;
      providerLabel: string;
    };
    expect(result.message).toBe('How would you like to log in to Codex?');
    expect(result.providerLabel).toBe('OpenAI');
    expect(result.options).toHaveLength(2);
    expect(result.options[0]).toMatchObject({
      label: 'Open a browser',
      description: 'Log in on this computer',
    });
    expect(result.options[1]).toMatchObject({
      label: 'Use a device code',
      description: 'Log in from another device',
    });
  });
});

describe('RuntimeAuth', () => {
  describe('constructor', () => {
    it('stores the host', () => {
      const host = makeHost();
      const auth = new RuntimeAuth(host);
      expect((auth as any).host).toBe(host);
    });
  });

  describe('authProviderLabel', () => {
    it('returns DeepSeek for deepseek-official', () => {
      const host = makeHost();
      const auth = new RuntimeAuth(host);
      expect((auth as any).authProviderLabel('deepseek-official')).toBe('DeepSeek');
    });

    it('returns Kilo Gateway for kilo', () => {
      const host = makeHost();
      const auth = new RuntimeAuth(host);
      const result = (auth as any).authProviderLabel('kilo');
      expect(result).toBe('Kilo Gateway');
    });

    it('returns label from authorization.list', () => {
      const ctx = makeCtx({
        authorization: {
          list: vi.fn((): any[] => [
            { key: 'llm-pi-ai/custom-provider', label: 'Custom Provider' },
          ]),
        },
      });
      const host = makeHost({ ctx });
      const auth = new RuntimeAuth(host);
      expect((auth as any).authProviderLabel('custom-provider')).toBe('Custom Provider');
    });

    it('returns provider name when no authorization entry', () => {
      const ctx = makeCtx({ authorization: { list: vi.fn((): any[] => []) } });
      const host = makeHost({ ctx });
      const auth = new RuntimeAuth(host);
      expect((auth as any).authProviderLabel('unknown-provider')).toBe('unknown-provider');
    });
  });

  describe('logoutCredentialRefs', () => {
    it('returns DEEPSEEK_API_KEY for deepseek-official', () => {
      const host = makeHost();
      const auth = new RuntimeAuth(host);
      expect((auth as any).logoutCredentialRefs('deepseek-official')).toEqual(['DEEPSEEK_API_KEY']);
    });

    it('returns KILO_API_KEY for kilo', () => {
      const host = makeHost();
      const auth = new RuntimeAuth(host);
      expect((auth as any).logoutCredentialRefs('kilo')).toEqual(['KILO_API_KEY']);
    });

    it('returns OFM_OPENCODE_SDK_API_KEY for ofm-opencode', () => {
      const host = makeHost();
      const auth = new RuntimeAuth(host);
      expect((auth as any).logoutCredentialRefs('ofm-opencode')).toEqual([
        'OFM_OPENCODE_SDK_API_KEY',
      ]);
    });

    it('returns nativeAuth.env from llm listConfigurableProviders', () => {
      const ctx = makeCtx({
        llm: {
          listConfigurableProviders: vi.fn((): any[] => [
            { provider: 'custom-provider', nativeAuth: { env: ['CUSTOM_KEY'] } },
          ]),
        },
      });
      const host = makeHost({ ctx });
      const auth = new RuntimeAuth(host);
      expect((auth as any).logoutCredentialRefs('custom-provider')).toEqual(['CUSTOM_KEY']);
    });

    it('returns empty array when no nativeAuth.env', () => {
      const ctx = makeCtx({
        llm: {
          listConfigurableProviders: vi.fn((): any[] => [
            { provider: 'custom-provider', nativeAuth: {} },
          ]),
        },
      });
      const host = makeHost({ ctx });
      const auth = new RuntimeAuth(host);
      expect((auth as any).logoutCredentialRefs('custom-provider')).toEqual([]);
    });

    it('returns empty array when provider not found', () => {
      const ctx = makeCtx({ llm: { listConfigurableProviders: vi.fn((): any[] => []) } });
      const host = makeHost({ ctx });
      const auth = new RuntimeAuth(host);
      expect((auth as any).logoutCredentialRefs('nonexistent')).toEqual([]);
    });
  });

  describe('revokeProviderCredential', () => {
    it('unsets deepseek-official credential', async () => {
      const credentials = { unset: vi.fn().mockResolvedValue(undefined) };
      const ctx = makeCtx({ credentials });
      const host = makeHost({ ctx });
      const auth = new RuntimeAuth(host);
      await (auth as any).revokeProviderCredential('deepseek-official');
      expect(credentials.unset).toHaveBeenCalled();
    });

    it('unsets kilo credential', async () => {
      const credentials = { unset: vi.fn().mockResolvedValue(undefined) };
      const ctx = makeCtx({ credentials });
      const host = makeHost({ ctx });
      const auth = new RuntimeAuth(host);
      await (auth as any).revokeProviderCredential('kilo');
      expect(credentials.unset).toHaveBeenCalled();
    });

    it('throws for unknown provider', async () => {
      const credentials = { unset: vi.fn().mockResolvedValue(undefined) };
      const authorization = { list: vi.fn((): any[] => []) };
      const ctx = makeCtx({ credentials, authorization });
      const host = makeHost({ ctx });
      const auth = new RuntimeAuth(host);
      await expect((auth as any).revokeProviderCredential('unknown-provider')).rejects.toThrow(
        'Unknown provider: unknown-provider.'
      );
    });
  });

  describe('authenticate with no model', () => {
    it('returns message when no model selected', async () => {
      const agent = { model: { current: vi.fn((): any => undefined) } };
      const host = makeHost({ agentHandle: () => makeAgentHandle(agent) });
      const auth = new RuntimeAuth(host);
      const result = await auth.authenticate();
      expect(result).toBe('No model selected — pick a model with /model first.');
    });
  });

  describe('logout with no credentials', () => {
    it('returns undefined for none source', async () => {
      const credentials = {
        describe: vi.fn().mockResolvedValue({ configured: false }),
      };
      const ctx = makeCtx({ credentials });
      const host = makeHost({ ctx });
      const auth = new RuntimeAuth(host);
      const result = await auth.logout('deepseek-official');
      expect(result).toBeUndefined();
    });
  });
});
