/**
 * Runtime Credentials resolution — where each route's credential comes from
 * (environment, store, oauth, ambient, installed, keyless), split out of
 * ./runtime-auth.ts. The login/logout flows and the probe stay behind.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import { credentialRef, credentialKey, type CredentialInfo } from '@deepseek-ai/dsh-credentials';
import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { KILO_PROVIDER_ID, KILO_API_KEY_ENV } from './custom-providers/kilo-config.js';
import { OFM_KILO_PROVIDER_ID, OFM_KILO_API_KEY_ENV } from './custom-providers/ofm-kilo-config.js';
import { OFM_OPENCODE_PROVIDER_ID } from './custom-providers/ofm-opencode-config.js';
import { builtinProviders } from './provider-catalog.ts';
import { CUSTOM_AUTH_PROVIDERS } from './runtime-fetch-lanes.ts';
import type { AuthProvider, AuthorizationFlow, CredentialSource } from './contract.ts';

/** Describe where a route's credentials come from. */
export function describeCredentialRef(ref: string, info: CredentialInfo): CredentialSource {
  switch (info.source) {
    case 'env':
      return { kind: 'environment', ref, label: `${ref} (environment)` };
    case 'project-env':
      return { kind: 'environment', ref, label: `${ref} (.env)` };
    case 'user-env':
      return { kind: 'environment', ref, label: `${ref} (DSH .env)` };
    case 'file':
      return { kind: 'store', label: `${ref} (saved)` };
    default:
      return { kind: 'ambient', label: info.source ? `${ref} (${info.source})` : ref };
  }
}

/** What Host hands this module: the live context, the agent handle, options. */
export interface CredentialsHost {
  readonly ctx: Context;
  agentHandle: () => AgentHandle | undefined;
  readonly options: { signal?: AbortSignal };
}

export class RuntimeAuthCredentials {
  private readonly host: CredentialsHost;

  constructor(host: CredentialsHost) {
    this.host = host;
  }

  private get ctx(): Context {
    return this.host.ctx;
  }
  private get options() {
    return this.host.options;
  }
  private get agent(): Agent {
    const h = this.host.agentHandle();
    if (!h) throw new Error('No model selected. Run /model.');
    return h.agent;
  }

  /** The working directory the skills service resolves against. */
  private async cd(): Promise<string> {
    return this.ctx.workingDirectory.ensure(this.agent);
  }

  authProviders(): AuthProvider[] {
    const fromAuthorization = this.authorizedAuthProviders();
    const known = new Set([
      ...fromAuthorization.map((item: AuthProvider) => item.value),
      'deepseek-official',
    ]);
    return [
      { value: 'deepseek-official', label: 'DeepSeek', description: 'deepseek-official · API key' },
      ...CUSTOM_AUTH_PROVIDERS.filter((item) => !known.has(item.value)),
      ...fromAuthorization.filter((item) => item.value !== KILO_PROVIDER_ID),
    ];
  }

  /** Providers whose authorization flow ships through the llm-pi-ai seam. */
  private authorizedAuthProviders(): AuthProvider[] {
    return this.ctx.authorization
      .list()
      .filter((flow) => flow.key.startsWith('llm-pi-ai/'))
      .map((flow): AuthProvider => ({
        value: flow.key.slice('llm-pi-ai/'.length),
        label: flow.label,
        description: `${flow.key.slice('llm-pi-ai/'.length)} · ${flow.methods.map((method) => (method.id === 'oauth' ? 'OAuth' : 'API key')).join(' / ')}`,
      }));
  }
  /**
   * List all authorization flows for LLM providers.
   * Exposed for UI layer to avoid direct ctx access.
   */
  getAuthorizationFlows(): AuthorizationFlow[] {
    return this.ctx.authorization
      .list()
      .filter((flow) => flow.key.startsWith('llm-pi-ai/'))
      .map((flow): AuthorizationFlow => ({
        key: flow.key,
        label: flow.label,
        methods: flow.methods.map((m) => ({ id: m.id, label: m.label })),
      }));
  }
  /**
   * Describe where a route's credentials come from.
   *
   * A stored login, a provider environment variable, and an ambient provider
   * source (AWS profiles, ADC files) are distinguished so the TUI can show
   * which one is active. Routes this build does not know — a provider added
   * through --patch — answer `unknown` rather than pretending to be logged out.
   */
  async credentialSource(provider?: string, signal?: AbortSignal): Promise<CredentialSource> {
    const route = provider ?? this.host.agentHandle()?.agent.model.current()?.provider;
    if (route === undefined) return { kind: 'none', label: 'No route selected' };
    if (route === 'deepseek-official') return this.officialRouteCredential();
    const stored = await this.storedRouteCredential(route);
    if (stored) return stored;
    // Prefer the route's declared ambient sources: this is a cheap answer and
    // avoids provider-specific credential resolution on every send.
    const native = this.nativeAuthFor(route);
    const ambient = await this.ambientRouteCredential(native);
    if (ambient) return ambient;
    const custom = await this.customRouteCredential(route);
    if (custom) return custom;
    return this.builtinRouteCredential(route, signal, native);
  }

  /** The route's declared native (env/OAuth) auth metadata, when it has any. */
  private nativeAuthFor(route: string) {
    return this.ctx.llm.listConfigurableProviders().find((item) => item.provider === route)
      ?.nativeAuth;
  }

  /**
   * The credential an ambient env source provides, or the verdict when a route
   * declares none at all: an OAuth-only route has no stored login here, while a
   * keyless route needs no credential. `undefined` means "keep looking".
   */
  private async ambientRouteCredential(
    native: { env: readonly string[]; oauth?: unknown } | undefined
  ): Promise<CredentialSource | undefined> {
    if (!native) return undefined;
    for (const ref of native.env) {
      const info = await this.ctx.credentials.describe(credentialRef(ref));
      if (info.configured) return describeCredentialRef(ref, info);
    }
    if (native.env.length === 0)
      return native.oauth
        ? { kind: 'none', label: 'Not logged in' }
        : { kind: 'keyless', label: 'No credentials required' };
    return undefined;
  }

  /** The first-party route: its own env key, or "not logged in". */
  private async officialRouteCredential(): Promise<CredentialSource> {
    const ref = 'DEEPSEEK_API_KEY';
    const info = await this.ctx.credentials.describe(credentialRef(ref));
    return info.configured
      ? describeCredentialRef(ref, info)
      : { kind: 'none', label: 'Not logged in' };
  }

  /** The stored llm-pi-ai login, if any: a grant reads as OAuth, a key as saved. */
  private async storedRouteCredential(route: string): Promise<CredentialSource | undefined> {
    const record = await this.ctx.credentials.describeRecord(credentialKey('llm-pi-ai', route));
    if (!record.configured) return undefined;
    return record.kind === 'grant'
      ? { kind: 'oauth', label: 'OAuth login (saved)' }
      : { kind: 'store', label: 'Saved credential' };
  }

  /** Hand-declared free routes (Kilo, OpenCode) that have no installed catalog entry. */
  private async customRouteCredential(route: string): Promise<CredentialSource | undefined> {
    if (route === OFM_KILO_PROVIDER_ID) {
      const ref = credentialRef(OFM_KILO_API_KEY_ENV);
      const info = await this.ctx.credentials.describe(ref);
      if (!info.configured) await this.ctx.credentials.set(ref, 'public');
      return { kind: 'keyless', label: 'No credentials required' };
    }
    if (route === OFM_OPENCODE_PROVIDER_ID)
      return { kind: 'keyless', label: 'No credentials required' };
    // Kilo is a hand-declared route: honour its declared env reference even
    // though it has no installed catalog entry or nativeAuth metadata.
    if (route === KILO_PROVIDER_ID) {
      const info = await this.ctx.credentials.describe(credentialRef(KILO_API_KEY_ENV));
      if (info.configured) return describeCredentialRef(KILO_API_KEY_ENV, info);
      return { kind: 'none', label: 'Not logged in' };
    }
    return undefined;
  }

  /** Run the installed provider's own api-key detection as the last resort. */
  private async builtinRouteCredential(
    route: string,
    signal: AbortSignal | undefined,
    native: { env: readonly string[] } | undefined
  ): Promise<CredentialSource> {
    const verdict = this.installedRouteVerdict(route);
    if (verdict) return verdict;
    const entry = builtinProviders().find((item) => item.id === route);
    const apiKey = entry?.auth.apiKey;
    if (apiKey === undefined) {
      // Built-in route without an api-key checker — nothing we can probe.
      return { kind: 'unknown', label: 'Provider-managed credentials' };
    }
    const input = this.apiKeyCheckInput(signal);
    try {
      const result = await (apiKey.check ? apiKey.check(input) : apiKey.resolve(input));
      return this.interpretApiKeyResult(result, native);
    } catch {
      // Detection failure alone must not claim the route is logged out.
      return { kind: 'unknown', label: 'Provider-managed credentials' };
    }
  }

  /** The verdict for a route with no api-key checker to run, or `undefined` to run it. */
  private installedRouteVerdict(route: string): CredentialSource | undefined {
    const installed = builtinProviders().find((item) => item.id === route);
    if (!installed) return { kind: 'unknown', label: 'Provider-managed credentials' };
    const { apiKey, oauth } = installed.auth;
    if (apiKey) return undefined;
    return oauth === undefined
      ? { kind: 'keyless', label: 'No credentials required' }
      : { kind: 'none', label: 'Not logged in' };
  }

  /** The env/file/signal surface a provider's api-key checker runs against. */
  private apiKeyCheckInput(signal: AbortSignal | undefined) {
    return {
      ctx: {
        env: async (name: string) =>
          (await this.ctx.credentials.resolve(credentialRef(name)))?.value,
        fileExists: async (path: string) => {
          try {
            await access(path.startsWith('~/') ? join(homedir(), path.slice(2)) : path);
            return true;
          } catch {
            return false;
          }
        },
      },
      signal: signal ?? this.options.signal ?? new AbortController().signal,
    };
  }

  /** Map a detection result onto a source: its env ref, a named ambient, or the generic label. */
  private interpretApiKeyResult(
    result: { source?: unknown } | undefined,
    native: { env: readonly string[] } | undefined
  ): CredentialSource {
    if (!result) return { kind: 'none', label: 'Not logged in' };
    const source = typeof result.source === 'string' && result.source ? result.source : undefined;
    if (!source) return { kind: 'ambient', label: 'Provider credentials' };
    const ref = native?.env.find((name) => source === name || source.includes(name));
    return ref
      ? { kind: 'environment', ref, label: `${ref} (environment)` }
      : { kind: 'ambient', label: source };
  }
  async hasCredentials(provider?: string, signal?: AbortSignal) {
    return (await this.credentialSource(provider, signal)).kind !== 'none';
  }
  /**
   * The ambient credential sources a route resolves without a manual login.
   *
   * `credentialSource` answers with the one source that is active; a route can
   * resolve from several at once (an AWS profile beside the SDK's default
   * chain), and the login surface lists them so the human sees what a login
   * would use before offering one. Empty for a route that needs nothing.
   *
   * Deliberately read-only: the same `describe` probes `credentialSource`
   * already makes, gathered into a list.
   */
  async ambientSources(provider?: string): Promise<string[]> {
    const route = provider ?? this.host.agentHandle()?.agent.model.current()?.provider;
    if (route === undefined) return [];
    const active = await this.credentialSource(route);
    const sources: string[] =
      active.kind === 'ambient' && active.label !== '' ? [active.label] : [];
    sources.push(...(await this.nativeAmbientLabels(route, sources)));
    return sources;
  }

  /**
   * Configured native (env-var) credential labels for a route, excluding the
   * refs the active source already names — listing both would read as two
   * credentials where there is one.
   */
  private async nativeAmbientLabels(route: string, taken: readonly string[]): Promise<string[]> {
    const native = this.ctx.llm
      .listConfigurableProviders()
      .find((item) => item.provider === route)?.nativeAuth;
    if (!native) return [];
    const labels: string[] = [];
    for (const ref of native.env) {
      const info = await this.ctx.credentials.describe(credentialRef(ref));
      if (!info.configured) continue;
      const label = describeCredentialRef(ref, info).label;
      if (
        !taken.some((existing) => existing.startsWith(ref)) &&
        !labels.some((l) => l.startsWith(ref))
      )
        labels.push(label);
    }
    return labels;
  }
}
