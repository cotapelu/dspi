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

describe('RuntimeAuth delegates', () => {
  function credentialStubs(overrides: Record<string, unknown> = {}) {
    const describe = vi.fn(async (ref: string) => {
      if (ref === 'DEEPSEEK_API_KEY') return { configured: true, source: 'env' };
      return { configured: false };
    });
    return {
      set: vi.fn().mockResolvedValue(undefined),
      describe,
      describeRecord: vi.fn().mockResolvedValue({ configured: false }),
      unset: vi.fn().mockResolvedValue(undefined),
      deleteRecord: vi.fn().mockResolvedValue(undefined),
      resolve: vi.fn().mockResolvedValue(undefined),
      ...overrides,
    };
  }

  function flow(
    label = 'Custom',
    methods: { id: string; label: string }[] = [{ id: 'oauth', label: 'OAuth' }]
  ) {
    return { key: 'llm-pi-ai/custom', label, methods };
  }

  it('lists providers and flows from the authorization seam', () => {
    const authorization = { list: vi.fn(() => [flow()]), cancel: vi.fn(), begin: vi.fn() };
    const ctx = makeCtx({ authorization, credentials: credentialStubs() });
    const auth = new RuntimeAuth(makeHost({ ctx }));
    expect(auth.authProviders().map((p) => p.value)).toContain('custom');
    expect(auth.getAuthorizationFlows()).toEqual([
      { key: 'llm-pi-ai/custom', label: 'Custom', methods: [{ id: 'oauth', label: 'OAuth' }] },
    ]);
  });

  it('answers credentialSource and hasCredentials through the credentials module', async () => {
    const ctx = makeCtx({ credentials: credentialStubs() });
    const auth = new RuntimeAuth(makeHost({ ctx }));
    await expect(auth.credentialSource('deepseek-official')).resolves.toMatchObject({
      kind: 'environment',
      ref: 'DEEPSEEK_API_KEY',
    });
    await expect(auth.hasCredentials('deepseek-official')).resolves.toBe(true);
  });

  it('reports no credentials for a route that has none configured', async () => {
    const credentials = credentialStubs({
      describe: vi.fn().mockResolvedValue({ configured: false }),
    });
    const ctx = makeCtx({ credentials });
    const auth = new RuntimeAuth(makeHost({ ctx }));
    await expect(auth.hasCredentials('deepseek-official')).resolves.toBe(false);
    await expect(auth.ambientSources('deepseek-official')).resolves.toEqual([]);
  });

  it('delegates the connection probe and its state', async () => {
    const ctx = makeCtx({ credentials: credentialStubs() });
    const auth = new RuntimeAuth(makeHost({ ctx }));
    const probe = (auth as any).probe;
    probe.testModelConnection = vi.fn().mockResolvedValue({ ok: true });
    probe.probeConnection = vi.fn().mockResolvedValue(undefined);
    await expect(auth.testModelConnection('p', 'm')).resolves.toEqual({ ok: true });
    await auth.probeConnection();
    expect(probe.probeConnection).toHaveBeenCalled();
    auth.connection = { ok: true } as any;
    expect(auth.connection).toEqual({ ok: true });
  });

  it('reports auth providers without the kilo flow duplicated', () => {
    const authorization = {
      list: vi.fn(() => [
        { key: 'llm-pi-ai/kilo', label: 'Kilo', methods: [{ id: 'api-key', label: 'API key' }] },
      ]),
      cancel: vi.fn(),
      begin: vi.fn(),
    };
    const ctx = makeCtx({ authorization, credentials: credentialStubs() });
    const auth = new RuntimeAuth(makeHost({ ctx }));
    const values = auth.authProviders().map((p) => p.value);
    expect(new Set(values).size).toBe(values.length);
    expect(values).toContain('deepseek-official');
  });
});

describe('RuntimeAuth.authenticate flows', () => {
  function credentialStubs(overrides: Record<string, unknown> = {}) {
    return {
      set: vi.fn().mockResolvedValue(undefined),
      describe: vi.fn().mockResolvedValue({ configured: false }),
      describeRecord: vi.fn().mockResolvedValue({ configured: false }),
      unset: vi.fn().mockResolvedValue(undefined),
      deleteRecord: vi.fn().mockResolvedValue(undefined),
      resolve: vi.fn().mockResolvedValue(undefined),
      ...overrides,
    };
  }

  function hostWith(
    ctxOverrides: Record<string, unknown>,
    onAuth?: (...args: any[]) => Promise<any>
  ) {
    const ctx = makeCtx(ctxOverrides);
    const callbacks = { onAuth };
    return { ctx, host: makeHost({ ctx, callbacks: () => callbacks }), onAuth };
  }

  it('seats a keyed provider credential from the prompt answer', async () => {
    const onAuth = vi.fn(async () => 'sk-secret');
    const { host } = hostWith({ credentials: credentialStubs() }, onAuth);
    const auth = new RuntimeAuth(host);
    auth.onAuthFailed = vi.fn();
    const result = await auth.authenticate(undefined, {
      provider: 'deepseek-official',
      reauthenticate: true,
    });
    expect(result).toBeUndefined();
    expect(onAuth).toHaveBeenCalledWith(
      'dspi/auth-prompt',
      expect.objectContaining({ kind: 'secret', providerLabel: 'DeepSeek' }),
      undefined
    );
    expect(host.ctx.credentials.set).toHaveBeenCalledWith('DEEPSEEK_API_KEY', 'sk-secret');
    expect(auth.onAuthFailed).toHaveBeenCalledWith(false);
  });

  it('trims the typed key before storing it', async () => {
    const onAuth = vi.fn(async () => '  padded-key  ');
    const { host } = hostWith({ credentials: credentialStubs() }, onAuth);
    const auth = new RuntimeAuth(host);
    await auth.authenticate(undefined, { provider: 'kilo', reauthenticate: true });
    expect(host.ctx.credentials.set).toHaveBeenCalledWith('KILO_API_KEY', 'padded-key');
  });

  it('keeps the existing credential when the key prompt answers empty', async () => {
    const credentials = credentialStubs();
    const { host } = hostWith({ credentials });
    const auth = new RuntimeAuth(host);
    await (auth as any).seatKeyedCredential(
      { ref: 'DEEPSEEK_API_KEY', message: 'DeepSeek API key' },
      async () => '   '
    );
    expect(credentials.set).not.toHaveBeenCalled();
  });

  it('seats a free route with the public placeholder without prompting', async () => {
    const credentials = credentialStubs();
    const { host } = hostWith({ credentials });
    const auth = new RuntimeAuth(host);
    await auth.authenticate(undefined, { provider: 'ofm-kilo', reauthenticate: true });
    expect(credentials.set).toHaveBeenCalledWith('OFM_KILO_API_KEY_ENV', 'public');
  });

  it('returns a plain notice for a keyless provider', async () => {
    const { host } = hostWith({ credentials: credentialStubs() });
    const auth = new RuntimeAuth(host);
    const result = await auth.authenticate(undefined, { provider: 'ofm-kilo' });
    expect(result).toBe('ofm-kilo does not require credentials.');
  });

  it('runs a multi-method provider flow end to end', async () => {
    const authorization = {
      list: vi.fn(() => [
        {
          key: 'llm-pi-ai/custom',
          label: 'Custom',
          methods: [
            { id: 'oauth', label: 'OAuth' },
            { id: 'api-key', label: 'API key' },
          ],
        },
      ]),
      cancel: vi.fn(),
      begin: vi.fn(async (input: any) => {
        input.interaction.notify({ kind: 'info', message: 'Opening browser' });
        const answer = await input.interaction.prompt({
          kind: 'select',
          message: 'Pick a mode',
          options: [{ id: 'a', label: 'A' }],
        });
        expect(answer).toBe('a');
        const secret = await input.interaction.prompt({ kind: 'secret', message: 'Token' });
        expect(secret).toBe('typed-token');
        return { status: 'authorized' };
      }),
    };
    const onAuth = vi.fn(async (_name: string, params: any) => {
      if (params.kind === 'select' && String(params.message).startsWith('How would you like')) {
        return 'api-key';
      }
      if (params.kind === 'select') return 'a';
      if (params.kind === 'secret') return 'typed-token';
      return '';
    });
    const { host } = hostWith({ credentials: credentialStubs(), authorization }, onAuth);
    const auth = new RuntimeAuth(host);
    const result = await auth.authenticate(undefined, { provider: 'custom', reauthenticate: true });
    expect(result).toBeUndefined();
    expect(authorization.begin).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'llm-pi-ai/custom', method: 'api-key' })
    );
    expect(onAuth).toHaveBeenCalledWith(
      'dspi/auth-notice',
      expect.objectContaining({ message: 'Opening browser' })
    );
  });

  it('takes the implicit oauth method for a single-method flow', async () => {
    const authorization = {
      list: vi.fn(() => [
        { key: 'llm-pi-ai/custom', label: 'Custom', methods: [{ id: 'oauth', label: 'OAuth' }] },
      ]),
      cancel: vi.fn(),
      begin: vi.fn(async () => ({ status: 'authorized' })),
    };
    const onAuth = vi.fn(async () => 'x');
    const { host } = hostWith({ credentials: credentialStubs(), authorization }, onAuth);
    const auth = new RuntimeAuth(host);
    await auth.authenticate(undefined, { provider: 'custom', reauthenticate: true });
    expect(authorization.begin).toHaveBeenCalledWith(expect.objectContaining({ method: 'oauth' }));
    expect(onAuth).not.toHaveBeenCalled();
  });

  it('falls back to the first method for a single non-oauth method and to oauth for none', async () => {
    const authorization = {
      list: vi.fn(() => [
        { key: 'llm-pi-ai/custom', label: 'Custom', methods: [{ id: 'api-key', label: 'Key' }] },
      ]),
      cancel: vi.fn(),
      begin: vi.fn(async () => ({ status: 'authorized' })),
    };
    const { host } = hostWith({ credentials: credentialStubs(), authorization });
    const auth = new RuntimeAuth(host);
    await auth.authenticate(undefined, { provider: 'custom', reauthenticate: true });
    expect(authorization.begin).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'api-key' })
    );
    authorization.list = vi.fn(() => [{ key: 'llm-pi-ai/custom', label: 'Custom', methods: [] }]);
    await auth.authenticate(undefined, { provider: 'custom', reauthenticate: true });
    expect(authorization.begin).toHaveBeenLastCalledWith(
      expect.objectContaining({ method: 'oauth' })
    );
  });

  it('refuses a provider that declares no authorization flow', async () => {
    const authorization = { list: vi.fn(() => []), cancel: vi.fn(), begin: vi.fn() };
    const { host } = hostWith({ credentials: credentialStubs(), authorization });
    const auth = new RuntimeAuth(host);
    await expect(
      auth.authenticate(undefined, { provider: 'custom', reauthenticate: true })
    ).rejects.toThrow('No login method for custom. Configure credentials and retry.');
  });

  it('treats a non-authorized flow result as a cancelled login', async () => {
    const authorization = {
      list: vi.fn(() => [
        { key: 'llm-pi-ai/custom', label: 'Custom', methods: [{ id: 'oauth', label: 'OAuth' }] },
      ]),
      cancel: vi.fn(),
      begin: vi.fn(async () => ({ status: 'cancelled' })),
    };
    const { host } = hostWith({ credentials: credentialStubs(), authorization });
    const auth = new RuntimeAuth(host);
    await expect(
      auth.authenticate(undefined, { provider: 'custom', reauthenticate: true })
    ).rejects.toThrow('Login cancelled');
  });

  it('stops when the caller already aborted the attempt', async () => {
    const authorization = {
      list: vi.fn(() => [
        { key: 'llm-pi-ai/custom', label: 'Custom', methods: [{ id: 'oauth', label: 'OAuth' }] },
      ]),
      cancel: vi.fn(),
      begin: vi.fn(async () => ({ status: 'authorized' })),
    };
    const { host } = hostWith({ credentials: credentialStubs(), authorization });
    const auth = new RuntimeAuth(host);
    const controller = new AbortController();
    controller.abort();
    await expect(
      auth.authenticate(controller.signal, { provider: 'custom', reauthenticate: true })
    ).rejects.toThrow();
  });

  it('treats an empty prompt answer as a declined login', async () => {
    const onAuth = vi.fn(async () => '');
    const { host } = hostWith({ credentials: credentialStubs() }, onAuth);
    const auth = new RuntimeAuth(host);
    await expect(
      auth.authenticate(undefined, { provider: 'deepseek-official', reauthenticate: true })
    ).rejects.toThrow();
    expect(host.ctx.credentials.set).not.toHaveBeenCalled();
  });

  it('steps back to the method select when a later question is declined', async () => {
    let attempt = 0;
    const authorization = {
      list: vi.fn(() => [
        {
          key: 'llm-pi-ai/custom',
          label: 'Custom',
          methods: [
            { id: 'oauth', label: 'OAuth' },
            { id: 'api-key', label: 'API key' },
          ],
        },
      ]),
      cancel: vi.fn(),
      begin: vi.fn(async (input: any) => {
        attempt += 1;
        if (attempt === 1) {
          await input.interaction.prompt({ kind: 'secret', message: 'Token' });
        }
        return { status: 'authorized' };
      }),
    };
    const onAuth = vi.fn(async (_name: string, params: any) => {
      if (params.kind === 'select') return 'oauth';
      return attempt === 1 ? '' : 'done';
    });
    const { host } = hostWith({ credentials: credentialStubs(), authorization }, onAuth);
    const auth = new RuntimeAuth(host);
    await auth.authenticate(undefined, { provider: 'custom', reauthenticate: true });
    expect(authorization.begin).toHaveBeenCalledTimes(2);
    expect(onAuth.mock.calls.filter((call) => call[1]?.kind === 'select').length).toBe(2);
  });

  it('forwards notice-send failures to console.error without throwing', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const authorization = {
        list: vi.fn(() => [
          { key: 'llm-pi-ai/custom', label: 'Custom', methods: [{ id: 'oauth', label: 'OAuth' }] },
        ]),
        cancel: vi.fn(),
        begin: vi.fn(async (input: any) => {
          input.interaction.notify({ message: 'hi' });
          return { status: 'authorized' };
        }),
      };
      const onAuth = vi.fn(async () => {
        throw new Error('notice sink down');
      });
      const { host } = hostWith({ credentials: credentialStubs(), authorization }, onAuth);
      const auth = new RuntimeAuth(host);
      await expect(
        auth.authenticate(undefined, { provider: 'custom', reauthenticate: true })
      ).resolves.toBeUndefined();
      await Promise.resolve();
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('combines the question signal with the attempt signal', async () => {
    const attemptController = new AbortController();
    const questionController = new AbortController();
    let seenSignal: AbortSignal | undefined;
    const authorization = {
      list: vi.fn(() => [
        { key: 'llm-pi-ai/custom', label: 'Custom', methods: [{ id: 'oauth', label: 'OAuth' }] },
      ]),
      cancel: vi.fn(),
      begin: vi.fn(async (input: any) => {
        seenSignal = await input.interaction.prompt({
          kind: 'secret',
          message: 'Token',
          signal: questionController.signal,
        });
        return { status: 'authorized' };
      }),
    };
    const onAuth = vi.fn(async (_name: string, _params: any, signal: AbortSignal) => {
      questionController.abort();
      expect(signal.aborted).toBe(true);
      return 'ok';
    });
    const { host } = hostWith({ credentials: credentialStubs(), authorization }, onAuth);
    const auth = new RuntimeAuth(host);
    await expect(
      auth.authenticate(attemptController.signal, { provider: 'custom', reauthenticate: true })
    ).rejects.toThrow();
    expect(onAuth).toHaveBeenCalled();
    void seenSignal;
  });

  it('uses the current model provider when no explicit provider is given', async () => {
    const onAuth = vi.fn(async () => 'sk-key');
    const credentials = credentialStubs({
      describe: vi.fn().mockResolvedValue({ configured: true, source: 'env' }),
    });
    const { host } = hostWith({ credentials }, onAuth);
    const auth = new RuntimeAuth(host);
    await auth.authenticate(undefined, { reauthenticate: true });
    expect(credentials.set).toHaveBeenCalledWith('DEEPSEEK_API_KEY', 'sk-key');
  });

  it('titles a generic provider with its provider name in the prompt', async () => {
    const onAuth = vi.fn(async () => 'tok');
    const authorization = {
      list: vi.fn(() => [
        { key: 'llm-pi-ai/custom', label: 'Custom', methods: [{ id: 'oauth', label: 'OAuth' }] },
      ]),
      cancel: vi.fn(),
      begin: vi.fn(async (input: any) => {
        await input.interaction.prompt({ kind: 'secret', message: 'Key' });
        return { status: 'authorized' };
      }),
    };
    const { host } = hostWith({ credentials: credentialStubs(), authorization }, onAuth);
    const auth = new RuntimeAuth(host);
    await auth.authenticate(undefined, { provider: 'custom', reauthenticate: true });
    expect(onAuth).toHaveBeenCalledWith(
      'dspi/auth-prompt',
      expect.objectContaining({ providerLabel: 'Custom' }),
      undefined
    );
  });
});

describe('RuntimeAuth.logout flows', () => {
  it('unsets the deepseek key and reports remaining refs', async () => {
    const credentials = {
      describe: vi
        .fn()
        .mockResolvedValueOnce({ configured: true, source: 'env' })
        .mockResolvedValue({ configured: true, source: 'env' }),
      unset: vi.fn().mockResolvedValue(undefined),
      describeRecord: vi.fn(),
    };
    const ctx = makeCtx({ credentials });
    const auth = new RuntimeAuth(makeHost({ ctx }));
    await expect(auth.logout('deepseek-official')).resolves.toEqual(['DEEPSEEK_API_KEY']);
    expect(credentials.unset).toHaveBeenCalled();
  });

  it('returns undefined for a keyless route', async () => {
    const credentials = {
      describe: vi.fn().mockResolvedValue({ configured: false }),
      set: vi.fn().mockResolvedValue(undefined),
      describeRecord: vi.fn().mockResolvedValue({ configured: false }),
      unset: vi.fn(),
    };
    const ctx = makeCtx({ credentials });
    const auth = new RuntimeAuth(makeHost({ ctx }));
    await expect(auth.logout('ofm-kilo')).resolves.toBeUndefined();
  });

  it('cancels the flow and deletes the record for a generic provider', async () => {
    const credentials = {
      describe: vi.fn(async (ref: string) =>
        ref === 'CUSTOM_KEY' ? { configured: true, source: 'env' } : { configured: false }
      ),
      describeRecord: vi.fn().mockResolvedValue({ configured: true, kind: 'grant' }),
      unset: vi.fn().mockResolvedValue(undefined),
      deleteRecord: vi.fn().mockResolvedValue(undefined),
    };
    const authorization = {
      list: vi.fn(() => [
        { key: 'llm-pi-ai/custom', label: 'Custom', methods: [{ id: 'oauth', label: 'OAuth' }] },
      ]),
      cancel: vi.fn(),
      begin: vi.fn(),
    };
    const llm = {
      listConfigurableProviders: vi.fn(() => [
        { provider: 'custom', nativeAuth: { env: ['CUSTOM_KEY'] } },
      ]),
    };
    const ctx = makeCtx({ credentials, authorization, llm });
    const auth = new RuntimeAuth(makeHost({ ctx }));
    await expect(auth.logout('custom')).resolves.toEqual(['CUSTOM_KEY']);
    expect(authorization.cancel).toHaveBeenCalledWith('llm-pi-ai/custom');
    expect(credentials.deleteRecord).toHaveBeenCalled();
  });

  it('throws when revoking an unknown generic provider', async () => {
    const credentials = {
      describe: vi.fn().mockResolvedValue({ configured: false }),
      describeRecord: vi.fn().mockResolvedValue({ configured: false }),
      unset: vi.fn(),
    };
    const authorization = { list: vi.fn(() => []), cancel: vi.fn(), begin: vi.fn() };
    const ctx = makeCtx({ credentials, authorization });
    const auth = new RuntimeAuth(makeHost({ ctx }));
    await expect((auth as any).revokeProviderCredential('unknown')).rejects.toThrow(
      'Unknown provider: unknown.'
    );
  });
});

describe('authPromptDisplay codex branch', () => {
  it('leaves unknown method ids unlabelled and drops their description', () => {
    const options = [
      { id: 'browser', label: 'Open a browser' },
      { id: 'future', label: 'Future method' },
    ];
    const result = authPromptDisplay(
      { kind: 'select', message: 'Select OpenAI Codex login method', options },
      'OpenAI'
    ) as { options: { id: string; label: string; description?: string }[] };
    expect(result.options[1]).toMatchObject({ id: 'future', label: 'Future method' });
    expect(result.options[1]?.description).toBeUndefined();
  });
});
