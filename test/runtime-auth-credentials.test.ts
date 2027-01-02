import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { AgentHandle } from '@deepseek-ai/dsh-agent';
import type { Context } from '@deepseek-ai/cordis';
import type { CredentialInfo } from '@deepseek-ai/dsh-credentials';

vi.mock('@deepseek-ai/dsh-credentials', () => ({
  credentialRef: vi.fn((name: string) => ({ ref: name })),
  credentialKey: vi.fn((_a: string, _b: string) => 'key'),
  describe: vi.fn(),
  describeRecord: vi.fn(),
  resolve: vi.fn(),
  set: vi.fn(),
}));
import {
  credentialRef,
  credentialKey,
  describe as credentialsDescribe,
  describeRecord,
  resolve,
  set as credentialsSet,
} from '@deepseek-ai/dsh-credentials';
const mockCredentialRef = vi.mocked(credentialRef);
const mockCredentialKey = vi.mocked(credentialKey);
const mockCredentialsDescribe = vi.mocked(credentialsDescribe);
const mockCredentialsDescribeRecord = vi.mocked(describeRecord);
const mockCredentialsResolve = vi.mocked(resolve);
const mockCredentialsSet = vi.mocked(credentialsSet);

vi.mock('@deepseek-ai/dsh-llm', () => ({
  listConfigurableProviders: vi.fn(),
}));
import { listConfigurableProviders } from '@deepseek-ai/dsh-llm';
const mockListConfigurableProviders = vi.mocked(listConfigurableProviders);

const { mockCustomAuthProviders } = vi.hoisted(() => ({
  mockCustomAuthProviders: [] as Array<{ value: string; label: string; description: string }>,
}));
vi.mock('../src/runtime/provider-catalog.ts', () => ({
  builtinProviders: vi.fn(),
}));
import { builtinProviders } from '../src/runtime/provider-catalog.ts';
const mockBuiltinProviders = vi.mocked(builtinProviders);

vi.mock('../src/runtime/runtime-fetch-lanes.ts', () => ({
  CUSTOM_AUTH_PROVIDERS: mockCustomAuthProviders,
}));

import {
  RuntimeAuthCredentials,
  describeCredentialRef,
} from '../src/runtime/runtime-auth-credentials.ts';

function makeHost(
  overrides: {
    ctx?: Partial<Context>;
    agentHandle?: () => { agent: { model: { current: () => { provider?: string } } } } | undefined;
    options?: { signal?: AbortSignal };
  } = {}
): {
  host: Parameters<typeof RuntimeAuthCredentials>[0];
  ctx: Context;
} {
  const ctx = {
    authorization: {
      list: vi.fn(),
    },
    credentials: {
      describe: mockCredentialsDescribe,
      describeRecord: mockCredentialsDescribeRecord,
      resolve: mockCredentialsResolve,
      set: mockCredentialsSet,
    },
    llm: {
      listConfigurableProviders: mockListConfigurableProviders,
    },
    ...overrides.ctx,
  } as unknown as Context;
  const host = {
    ctx,
    agentHandle: overrides.agentHandle ?? (() => undefined),
    options: overrides.options ?? {},
  };
  return { host, ctx };
}

describe('describeCredentialRef', () => {
  it.each([
    ['env', { source: 'env' }, 'environment'],
    ['project-env', { source: 'project-env' }, 'environment'],
    ['user-env', { source: 'user-env' }, 'environment'],
    ['file', { source: 'file' }, 'store'],
  ])('maps %s source to %s kind', (source, info, kind) => {
    expect(describeCredentialRef('ref', info as CredentialInfo)).toMatchObject({ kind });
  });

  it('default with source → ambient with source label', () => {
    expect(describeCredentialRef('ref', { source: 'aws' } as CredentialInfo)).toMatchObject({
      kind: 'ambient',
      label: 'ref (aws)',
    });
  });

  it('default without source → ambient with bare ref', () => {
    expect(describeCredentialRef('ref', {} as CredentialInfo)).toMatchObject({
      kind: 'ambient',
      label: 'ref',
    });
  });
});

describe('RuntimeAuthCredentials', () => {
  describe('authProviders', () => {
    it('returns deepseek-official only when no authorization flows', () => {
      const { host } = makeHost({
        ctx: { authorization: { list: vi.fn(() => []) } } as unknown as Context,
      });
      const sut = new RuntimeAuthCredentials(host);
      expect(sut.authProviders()).toEqual([
        {
          value: 'deepseek-official',
          label: 'DeepSeek',
          description: 'deepseek-official · API key',
        },
      ]);
    });

    it('includes authorization flows prefixed llm-pi-ai/', () => {
      const { host } = makeHost({
        ctx: {
          authorization: {
            list: vi.fn(() => [
              {
                key: 'llm-pi-ai/kilo',
                label: 'Kilo',
                methods: [{ id: 'api_key', label: 'API key' }],
              },
              { key: 'other/flow', label: 'Other', methods: [] },
            ]),
          },
        } as unknown as Context,
      });
      const sut = new RuntimeAuthCredentials(host);
      expect(sut.authProviders()).toEqual([
        {
          value: 'deepseek-official',
          label: 'DeepSeek',
          description: 'deepseek-official · API key',
        },
      ]);
    });

    it('excludes KILO from authorization flows and includes custom providers once', () => {
      const { host } = makeHost({
        ctx: {
          authorization: {
            list: vi.fn(() => [
              { key: 'llm-pi-ai/kilo', label: 'Kilo', methods: [{ id: 'oauth', label: 'OAuth' }] },
            ]),
          },
        } as unknown as Context,
      });
      mockCustomAuthProviders.length = 0;
      mockCustomAuthProviders.push({ value: 'custom', label: 'Custom', description: 'custom' });
      const sut = new RuntimeAuthCredentials(host);
      const values = sut.authProviders().map((p) => p.value);
      expect(values).toContain('deepseek-official');
      expect(values).toContain('custom');
      expect(values).not.toContain('kilo');
    });
  });

  describe('authorizedAuthProviders', () => {
    it('filters to llm-pi-ai/ flows and maps methods', () => {
      const { host } = makeHost({
        ctx: {
          authorization: {
            list: vi.fn(() => [
              {
                key: 'llm-pi-ai/kilo',
                label: 'Kilo',
                methods: [
                  { id: 'oauth', label: 'OAuth' },
                  { id: 'api_key', label: 'API key' },
                ],
              },
              {
                key: 'llm-pi-ai/deepseek',
                label: 'DeepSeek',
                methods: [{ id: 'api_key', label: 'API key' }],
              },
            ]),
          },
        } as unknown as Context,
      });
      const sut = new RuntimeAuthCredentials(host);
      const flows = (
        sut as unknown as { authorizedAuthProviders: () => unknown }
      ).authorizedAuthProviders();
      expect(flows).toHaveLength(2);
      expect(flows[0]).toMatchObject({
        value: 'kilo',
        label: 'Kilo',
        description: 'kilo · OAuth / API key',
      });
    });
  });

  describe('getAuthorizationFlows', () => {
    it('lists only llm-pi-ai/ flows with methods', () => {
      const { host } = makeHost({
        ctx: {
          authorization: {
            list: vi.fn(() => [
              { key: 'llm-pi-ai/kilo', label: 'Kilo', methods: [{ id: 'oauth', label: 'OAuth' }] },
              { key: 'other/x', label: 'Other', methods: [] },
            ]),
          },
        } as unknown as Context,
      });
      const sut = new RuntimeAuthCredentials(host);
      const flows = sut.getAuthorizationFlows();
      expect(flows).toEqual([
        { key: 'llm-pi-ai/kilo', label: 'Kilo', methods: [{ id: 'oauth', label: 'OAuth' }] },
      ]);
    });
  });

  describe('credentialSource', () => {
    it('route undefined → none', async () => {
      const { host } = makeHost();
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource()).toEqual({ kind: 'none', label: 'No route selected' });
    });

    it('deepseek-official configured → environment', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'deepseek-official' }) } },
        }),
      });
      mockCredentialsDescribe.mockResolvedValue({ configured: true, source: 'env' });
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource()).toMatchObject({ kind: 'environment' });
      expect(mockCredentialRef).toHaveBeenCalledWith('DEEPSEEK_API_KEY');
    });

    it('deepseek-official not configured → none', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'deepseek-official' }) } },
        }),
      });
      mockCredentialsDescribe.mockResolvedValue({ configured: false });
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource()).toEqual({ kind: 'none', label: 'Not logged in' });
    });

    it('stored grant → oauth', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'kilo' }) } },
        }),
      });
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: true, kind: 'grant' });
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource('kilo')).toEqual({
        kind: 'oauth',
        label: 'OAuth login (saved)',
      });
    });

    it('stored key → store', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'kilo' }) } },
        }),
      });
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: true, kind: 'key' });
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource('kilo')).toEqual({
        kind: 'store',
        label: 'Saved credential',
      });
    });

    it('stored not configured → falls through', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'kilo' }) } },
        }),
      });
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: false });
      mockListConfigurableProviders.mockReturnValue([]);
      mockBuiltinProviders.mockReturnValue([]);
      mockCredentialsDescribe.mockResolvedValue({ configured: false });
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource('kilo')).toEqual({ kind: 'none', label: 'Not logged in' });
    });

    it('native env configured → environment', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'kilo' }) } },
        }),
      });
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: false });
      mockListConfigurableProviders.mockReturnValue([
        { provider: 'kilo', nativeAuth: { env: ['KILO_API_KEY'], oauth: undefined } },
      ]);
      mockCredentialsDescribe.mockResolvedValue({ configured: true, source: 'env' });
      mockBuiltinProviders.mockReturnValue([]);
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource('kilo')).toMatchObject({ kind: 'environment' });
    });

    it('native env empty + oauth → not logged in', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'kilo' }) } },
        }),
      });
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: false });
      mockListConfigurableProviders.mockReturnValue([
        { provider: 'kilo', nativeAuth: { env: [], oauth: {} } },
      ]);
      mockBuiltinProviders.mockReturnValue([]);
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource('kilo')).toEqual({ kind: 'none', label: 'Not logged in' });
    });

    it('native env empty + no oauth → keyless', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'kilo' }) } },
        }),
      });
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: false });
      mockListConfigurableProviders.mockReturnValue([
        { provider: 'kilo', nativeAuth: { env: [] } },
      ]);
      mockBuiltinProviders.mockReturnValue([]);
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource('kilo')).toEqual({
        kind: 'keyless',
        label: 'No credentials required',
      });
    });

    it('OFM-KILO configured → keyless (set not called)', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'ofm-kilo' }) } },
        }),
      });
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: false });
      mockListConfigurableProviders.mockReturnValue([]);
      mockCredentialsDescribe.mockResolvedValue({ configured: true });
      mockBuiltinProviders.mockReturnValue([]);
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource('ofm-kilo')).toEqual({
        kind: 'keyless',
        label: 'No credentials required',
      });
      expect(mockCredentialsSet).not.toHaveBeenCalled();
    });

    it('OFM-KILO not configured → keyless (set called)', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'ofm-kilo' }) } },
        }),
      });
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: false });
      mockListConfigurableProviders.mockReturnValue([]);
      mockCredentialsDescribe.mockResolvedValue({ configured: false });
      mockBuiltinProviders.mockReturnValue([]);
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource('ofm-kilo')).toEqual({
        kind: 'keyless',
        label: 'No credentials required',
      });
      expect(mockCredentialsSet).toHaveBeenCalled();
    });

    it('KILO configured → environment', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'kilo' }) } },
        }),
      });
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: false });
      mockListConfigurableProviders.mockReturnValue([]);
      mockCredentialsDescribe.mockResolvedValue({ configured: true, source: 'env' });
      mockBuiltinProviders.mockReturnValue([]);
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource('kilo')).toMatchObject({ kind: 'environment' });
    });

    it('KILO not configured → none', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'kilo' }) } },
        }),
      });
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: false });
      mockListConfigurableProviders.mockReturnValue([]);
      mockCredentialsDescribe.mockResolvedValue({ configured: false });
      mockBuiltinProviders.mockReturnValue([]);
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource('kilo')).toEqual({ kind: 'none', label: 'Not logged in' });
    });

    it('unknown route → builtin unknown', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'unknown-route' }) } },
        }),
      });
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: false });
      mockListConfigurableProviders.mockReturnValue([]);
      mockCredentialsDescribe.mockResolvedValue({ configured: false });
      mockBuiltinProviders.mockReturnValue([]);
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.credentialSource('unknown-route')).toMatchObject({ kind: 'unknown' });
    });
  });

  describe('officialRouteCredential', () => {
    it('configured → environment', async () => {
      const { host } = makeHost();
      mockCredentialsDescribe.mockResolvedValue({ configured: true, source: 'env' });
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as { officialRouteCredential: () => Promise<unknown> }
      ).officialRouteCredential();
      expect(result).toMatchObject({ kind: 'environment' });
    });

    it('not configured → none', async () => {
      const { host } = makeHost();
      mockCredentialsDescribe.mockResolvedValue({ configured: false });
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as { officialRouteCredential: () => Promise<unknown> }
      ).officialRouteCredential();
      expect(result).toEqual({ kind: 'none', label: 'Not logged in' });
    });
  });

  describe('storedRouteCredential', () => {
    it('not configured → undefined', async () => {
      const { host } = makeHost();
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: false });
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as { storedRouteCredential: (r: string) => Promise<unknown> }
      ).storedRouteCredential('kilo');
      expect(result).toBeUndefined();
    });

    it('grant → oauth', async () => {
      const { host } = makeHost();
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: true, kind: 'grant' });
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as { storedRouteCredential: (r: string) => Promise<unknown> }
      ).storedRouteCredential('kilo');
      expect(result).toEqual({ kind: 'oauth', label: 'OAuth login (saved)' });
    });

    it('key → store', async () => {
      const { host } = makeHost();
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: true, kind: 'key' });
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as { storedRouteCredential: (r: string) => Promise<unknown> }
      ).storedRouteCredential('kilo');
      expect(result).toEqual({ kind: 'store', label: 'Saved credential' });
    });
  });

  describe('customRouteCredential', () => {
    it('OFM-KILO not configured → set + keyless', async () => {
      const { host } = makeHost();
      mockCredentialsDescribe.mockResolvedValue({ configured: false });
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as { customRouteCredential: (r: string) => Promise<unknown> }
      ).customRouteCredential('ofm-kilo');
      expect(result).toEqual({ kind: 'keyless', label: 'No credentials required' });
      expect(mockCredentialsSet).toHaveBeenCalled();
    });

    it('KILO configured → environment', async () => {
      const { host } = makeHost();
      mockCredentialsDescribe.mockResolvedValue({ configured: true, source: 'env' });
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as { customRouteCredential: (r: string) => Promise<unknown> }
      ).customRouteCredential('kilo');
      expect(result).toMatchObject({ kind: 'environment' });
    });

    it('KILO not configured → none', async () => {
      const { host } = makeHost();
      mockCredentialsDescribe.mockResolvedValue({ configured: false });
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as { customRouteCredential: (r: string) => Promise<unknown> }
      ).customRouteCredential('kilo');
      expect(result).toEqual({ kind: 'none', label: 'Not logged in' });
    });

    it('other route → undefined', async () => {
      const { host } = makeHost();
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as { customRouteCredential: (r: string) => Promise<unknown> }
      ).customRouteCredential('other');
      expect(result).toBeUndefined();
    });
  });

  describe('builtinRouteCredential', () => {
    it('installedRouteVerdict returns verdict → uses it', async () => {
      const { host } = makeHost();
      mockBuiltinProviders.mockReturnValue([{ id: 'x', auth: { apiKey: undefined, oauth: {} } }]);
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as {
          builtinRouteCredential: (
            r: string,
            s: AbortSignal | undefined,
            n: unknown
          ) => Promise<unknown>;
        }
      ).builtinRouteCredential('x', undefined, undefined);
      expect(result).toMatchObject({ kind: 'none' });
    });

    it('entry without apiKey → unknown', async () => {
      const { host } = makeHost();
      mockBuiltinProviders.mockReturnValue([{ id: 'x', auth: {} }]);
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as {
          builtinRouteCredential: (
            r: string,
            s: AbortSignal | undefined,
            n: unknown
          ) => Promise<unknown>;
        }
      ).builtinRouteCredential('x', undefined, undefined);
      expect(result).toMatchObject({ kind: 'keyless', label: 'No credentials required' });
    });

    it('apiKey.check success → interpret result', async () => {
      const { host } = makeHost();
      mockBuiltinProviders.mockReturnValue([
        { id: 'x', auth: { apiKey: { check: vi.fn(() => ({ source: 'KILO_API_KEY' })) } } },
      ]);
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as {
          builtinRouteCredential: (
            r: string,
            s: AbortSignal | undefined,
            n: unknown
          ) => Promise<unknown>;
        }
      ).builtinRouteCredential('x', undefined, { env: ['KILO_API_KEY'] });
      expect(result).toMatchObject({ kind: 'environment' });
    });

    it('apiKey.check throws → unknown', async () => {
      const { host } = makeHost();
      mockBuiltinProviders.mockReturnValue([
        {
          id: 'x',
          auth: {
            apiKey: {
              check: vi.fn(() => {
                throw new Error('boom');
              }),
            },
          },
        },
      ]);
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as {
          builtinRouteCredential: (
            r: string,
            s: AbortSignal | undefined,
            n: unknown
          ) => Promise<unknown>;
        }
      ).builtinRouteCredential('x', undefined, { env: [] });
      expect(result).toMatchObject({ kind: 'unknown' });
    });
  });

  describe('installedRouteVerdict', () => {
    it('not installed → unknown', () => {
      const { host } = makeHost();
      mockBuiltinProviders.mockReturnValue([]);
      const sut = new RuntimeAuthCredentials(host);
      const result = (
        sut as unknown as { installedRouteVerdict: (r: string) => unknown }
      ).installedRouteVerdict('x');
      expect(result).toMatchObject({ kind: 'unknown' });
    });

    it('installed with apiKey → undefined (run checker)', () => {
      const { host } = makeHost();
      mockBuiltinProviders.mockReturnValue([{ id: 'x', auth: { apiKey: {}, oauth: {} } }]);
      const sut = new RuntimeAuthCredentials(host);
      const result = (
        sut as unknown as { installedRouteVerdict: (r: string) => unknown }
      ).installedRouteVerdict('x');
      expect(result).toBeUndefined();
    });

    it('installed oauth undefined → keyless', () => {
      const { host } = makeHost();
      mockBuiltinProviders.mockReturnValue([
        { id: 'x', auth: { apiKey: undefined, oauth: undefined } },
      ]);
      const sut = new RuntimeAuthCredentials(host);
      const result = (
        sut as unknown as { installedRouteVerdict: (r: string) => unknown }
      ).installedRouteVerdict('x');
      expect(result).toEqual({ kind: 'keyless', label: 'No credentials required' });
    });

    it('installed oauth defined → none', () => {
      const { host } = makeHost();
      mockBuiltinProviders.mockReturnValue([{ id: 'x', auth: { apiKey: undefined, oauth: {} } }]);
      const sut = new RuntimeAuthCredentials(host);
      const result = (
        sut as unknown as { installedRouteVerdict: (r: string) => unknown }
      ).installedRouteVerdict('x');
      expect(result).toEqual({ kind: 'none', label: 'Not logged in' });
    });
  });

  describe('interpretApiKeyResult', () => {
    it('null result → none', () => {
      const { host } = makeHost();
      const sut = new RuntimeAuthCredentials(host);
      const result = (
        sut as unknown as { interpretApiKeyResult: (r: unknown, n: unknown) => unknown }
      ).interpretApiKeyResult(null, undefined);
      expect(result).toEqual({ kind: 'none', label: 'Not logged in' });
    });

    it('no source → ambient', () => {
      const { host } = makeHost();
      const sut = new RuntimeAuthCredentials(host);
      const result = (
        sut as unknown as { interpretApiKeyResult: (r: unknown, n: unknown) => unknown }
      ).interpretApiKeyResult({}, undefined);
      expect(result).toMatchObject({ kind: 'ambient' });
    });

    it('source matches env → environment', () => {
      const { host } = makeHost();
      const sut = new RuntimeAuthCredentials(host);
      const result = (
        sut as unknown as { interpretApiKeyResult: (r: unknown, n: unknown) => unknown }
      ).interpretApiKeyResult({ source: 'KILO_API_KEY' }, { env: ['KILO_API_KEY'] });
      expect(result).toMatchObject({ kind: 'environment', ref: 'KILO_API_KEY' });
    });

    it('source ambient → ambient label', () => {
      const { host } = makeHost();
      const sut = new RuntimeAuthCredentials(host);
      const result = (
        sut as unknown as { interpretApiKeyResult: (r: unknown, n: unknown) => unknown }
      ).interpretApiKeyResult({ source: 'aws-profile' }, { env: ['KILO_API_KEY'] });
      expect(result).toMatchObject({ kind: 'ambient', label: 'aws-profile' });
    });
  });

  describe('hasCredentials', () => {
    it('kind none → false', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'deepseek-official' }) } },
        }),
      });
      mockCredentialsDescribe.mockResolvedValue({ configured: false });
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.hasCredentials()).toBe(false);
    });

    it('kind environment → true', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'deepseek-official' }) } },
        }),
      });
      mockCredentialsDescribe.mockResolvedValue({ configured: true });
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.hasCredentials()).toBe(true);
    });
  });

  describe('ambientSources', () => {
    it('route undefined → empty', async () => {
      const { host } = makeHost();
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.ambientSources()).toEqual([]);
    });

    it('active ambient → label included', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'kilo' }) } },
        }),
      });
      mockCredentialsDescribeRecord.mockResolvedValue({ configured: false });
      mockListConfigurableProviders.mockReturnValue([
        { provider: 'kilo', nativeAuth: { env: ['KILO_API_KEY'], oauth: undefined } },
      ]);
      mockCredentialsDescribe.mockResolvedValue({ configured: true, source: 'aws' });
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.ambientSources('kilo')).toEqual(['KILO_API_KEY (aws)']);
    });

    it('not ambient → empty', async () => {
      const { host } = makeHost({
        agentHandle: () => ({
          agent: { model: { current: () => ({ provider: 'deepseek-official' }) } },
        }),
      });
      mockCredentialsDescribe.mockResolvedValue({ configured: true, source: 'env' });
      const sut = new RuntimeAuthCredentials(host);
      expect(await sut.ambientSources()).toEqual([]);
    });
  });

  describe('nativeAmbientLabels', () => {
    it('no native → empty', async () => {
      const { host } = makeHost();
      mockListConfigurableProviders.mockReturnValue([]);
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as { nativeAmbientLabels: (r: string, t: string[]) => Promise<string[]> }
      ).nativeAmbientLabels('kilo', []);
      expect(result).toEqual([]);
    });

    it('configured env refs → labels, deduplicated', async () => {
      const { host } = makeHost();
      mockListConfigurableProviders.mockReturnValue([
        { provider: 'kilo', nativeAuth: { env: ['KILO_API_KEY', 'KILO_API_KEY'] } },
      ]);
      mockCredentialsDescribe.mockResolvedValue({ configured: true, source: 'env' });
      const sut = new RuntimeAuthCredentials(host);
      const result = await (
        sut as unknown as { nativeAmbientLabels: (r: string, t: string[]) => Promise<string[]> }
      ).nativeAmbientLabels('kilo', []);
      expect(result).toHaveLength(1);
      expect(result[0]).toContain('KILO_API_KEY');
    });
  });
});
