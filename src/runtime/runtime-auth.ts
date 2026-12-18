/**
 * Runtime Credentials — extracted from Runtime (ratchet Q-1).
 *
 * Owns everything about route credentials: where each route's credential
 * comes from, the login/logout flows, the auth-failure retry, and the
 * one-token connection probe the status row reports.
 *
 * Runtime keeps thin delegators to this module so every existing call site
 * (TUI and tests alike) keeps working unchanged.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { AgentHandle } from '@deepseek-ai/dsh-agent';
import type { TokenUsage } from '@deepseek-ai/dsh-llm';
import { credentialRef, credentialKey } from '@deepseek-ai/dsh-credentials';
import { AuthorizationDeclinedError } from '@deepseek-ai/dsh-authorization';
import { isAuthFailure } from '../runtime-events.ts';
import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { SessionId } from '@deepseek-ai/dsh-session';
import {
  KILO_PROVIDER_ID,
  KILO_DISPLAY_NAME,
  KILO_API_KEY_ENV,
} from './custom-providers/kilo-config.js';
import { OFM_KILO_PROVIDER_ID, OFM_KILO_API_KEY_ENV } from './custom-providers/ofm-kilo-config.js';
import { OFM_OPENCODE_PROVIDER_ID } from './custom-providers/ofm-opencode-config.js';
import { builtinProviders } from './provider-catalog.ts';
import { ActivitySet } from './activities.ts';
import {
  authPromptDisplay,
  authMethodOptions,
  rememberSelection,
  describeCredentialRef,
  isProbeDelta,
  CUSTOM_AUTH_PROVIDERS,
  type ProbeState,
  KEYED_LOGIN_REFS,
  FREE_LOGIN_REFS,
  type AuthPrompt,
} from './runtime.ts';
import type {
  AuthProvider,
  AuthorizationFlow,
  Callbacks,
  CredentialSource,
  ModelConnectionTestResult,
} from './contract.ts';

/** The accumulated state of one one-token probe request. */

/** The mutable state the auth prompt adapter shares with its attempt loop. */
interface AuthPromptState {
  /** Answers already chosen at selects, so a step back replays them. */
  selections: string[];
  /** How many replay answers this attempt already handed out. */
  cursor: number;
  /** Set when a decline unwound one selection (a step back, not an exit). */
  goingBack: boolean;
}

/** What Host hands this module so it can touch the live agent and the TUI. */
export interface AuthHost {
  readonly ctx: Context;
  readonly options: { signal?: AbortSignal };
  /** Read live: Runtime.open() swaps the callbacks object after construction. */
  callbacks: () => Callbacks;
  /** The live agent handle, so a route's provider can be read from it. */
  agentHandle: () => AgentHandle | undefined;
  /** Cancellable work owned by the runtime, so a probe tracks its activity. */
  activities: ActivitySet;
}

export class RuntimeAuth {
  private readonly host: AuthHost;
  /** The last connection probe's facts (window, usage, speed). */
  connection?: {
    contextWindow?: number;
    latest?: TokenUsage;
    generationMs?: number;
    outputTokensPerSecond?: number;
  };

  constructor(host: AuthHost) {
    this.host = host;
  }

  private get ctx(): Context {
    return this.host.ctx;
  }
  private get options() {
    return this.host.options;
  }
  private get callbacks() {
    return this.host.callbacks();
  }
  private get agentHandle(): AgentHandle | undefined {
    return this.host.agentHandle();
  }
  private get agent() {
    const h = this.host.agentHandle();
    if (!h) throw new Error('No model selected. Run /model.');
    return h.agent;
  }

  /** Set from outside, because `Runtime.authFailed` is a public field tests write to. */
  onAuthFailed?: (failed: boolean) => void;
  private setAuthFailed(value: boolean): void {
    this.onAuthFailed?.(value);
  }

  private trackActivity(controller: AbortController): AbortController {
    return this.host.activities.add(controller);
  }

  /** Cancellable work runs under its own tracked activity, capping the runtime's. */
  private async withProbeActivity<T>(
    callerSignal: AbortSignal | undefined,
    body: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const activity = this.trackActivity(new AbortController());
    const signal = callerSignal
      ? AbortSignal.any([callerSignal, activity.signal])
      : activity.signal;
    try {
      return await body(signal);
    } finally {
      this.host.activities.delete(activity);
    }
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
    native: { env: readonly string[]; oauth?: unknown } | undefined,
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
    native: { env: readonly string[] } | undefined,
  ): Promise<CredentialSource> {
    const verdict = this.installedRouteVerdict(route);
    if (verdict) return verdict;
    const apiKey = builtinProviders().find((item) => item.id === route)!.auth.apiKey!;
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
    native: { env: readonly string[] } | undefined,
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
  /**
   * Log in to a provider.
   *
   * Explicit requests (`/login` and `dspi login`) refuse to replace a
   * working login. Automatic recovery from an expired token passes
   * `reauthenticate: true` so it is never blocked.
   *
   * Returns a short notice when login was skipped because it is unnecessary
   * or already active; `undefined` means the flow completed.
   */
  async authenticate(
    signal?: AbortSignal,
    options?: { provider?: string; onAuth?: Callbacks['onAuth']; reauthenticate?: boolean },
  ): Promise<string | undefined> {
    const provider = options?.provider ?? this.agent.model.current()!.provider;
    // An explicit re-authentication skips the "already logged in" notices.
    if (!options?.reauthenticate) {
      const notice = await this.authLoginNotice(provider, signal);
      if (notice) return notice;
    }
    const onAuth = options?.onAuth ?? this.callbacks.onAuth;
    // The name the login surface titles its prompts with, so a step the seam
    // words generically ("Enter your API key") still reads as this provider's.
    const providerLabel = this.authProviderLabel(provider);
    const state: AuthPromptState = { selections: [], cursor: 0, goingBack: false };
    const prompt = this.createAuthPrompt(onAuth, providerLabel, signal, state);
    await this.driveAuthAttempts(provider, signal, prompt, onAuth, state);
    this.setAuthFailed(false);
    return undefined;
  }

  /**
   * Keep attempting the login until it succeeds. A decline that unwound a
   * selection is a step back: the attempt starts over from the method select.
   * A decline at the top select, or an attempt the caller already withdrew,
   * leaves the login and surfaces as "Cancelled." in the UI.
   */
  private async driveAuthAttempts(
    provider: string,
    signal: AbortSignal | undefined,
    prompt: (params: Record<string, unknown>, promptSignal?: AbortSignal) => Promise<string>,
    onAuth: Callbacks['onAuth'] | undefined,
    state: AuthPromptState,
  ): Promise<void> {
    while (true) {
      state.selections.length = 0;
      state.cursor = 0;
      state.goingBack = false;
      try {
        await this.attemptProviderLogin(provider, signal, prompt, onAuth);
        return;
      } catch (error) {
        if (!state.goingBack || signal?.aborted) throw error;
      }
    }
  }

  /** The notice that ends the login before any prompt, or `undefined` to continue. */
  private async authLoginNotice(
    provider: string,
    signal?: AbortSignal,
  ): Promise<string | undefined> {
    const source = await this.credentialSource(provider, signal);
    if (source.kind === 'keyless') return `${provider} does not require credentials.`;
    if (source.kind !== 'none' && source.kind !== 'unknown')
      return `Already logged in to ${provider}.`;
    return undefined;
  }

  /** The human-facing name the login surface titles its prompts with. */
  private authProviderLabel(provider: string): string {
    if (provider === 'deepseek-official') return 'DeepSeek';
    if (provider === KILO_PROVIDER_ID) return KILO_DISPLAY_NAME;
    return (
      this.ctx.authorization.list().find((entry) => entry.key === `llm-pi-ai/${provider}`)?.label ??
      provider
    );
  }

  /**
   * The adapter that turns one DSH authorization question into a rendered
   * prompt — trimming the seam's trailing colons, titling with the provider,
   * and relabelling the Codex method select for humans.
   */
  private createAuthPrompt(
    onAuth: Callbacks['onAuth'] | undefined,
    providerLabel: string,
    signal: AbortSignal | undefined,
    state: AuthPromptState,
  ): (params: Record<string, unknown>, promptSignal?: AbortSignal) => Promise<string> {
    return async (params, promptSignal = signal) =>
      this.askAuthPrompt(params, promptSignal, onAuth, providerLabel, state);
  }

  /**
   * One question through the login surface: replay the chosen answer on a
   * step back, otherwise ask. An empty answer is a decline (which may instead
   * unwind one selection), and a chosen select answer is remembered.
   */
  private async askAuthPrompt(
    params: Record<string, unknown>,
    promptSignal: AbortSignal | undefined,
    onAuth: Callbacks['onAuth'] | undefined,
    providerLabel: string,
    state: AuthPromptState,
  ): Promise<string> {
    if (params.kind === 'select' && state.cursor < state.selections.length)
      return state.selections[state.cursor++]!;
    const answer = await onAuth?.(
      'dspi/auth-prompt',
      authPromptDisplay(params, providerLabel),
      promptSignal,
    );
    promptSignal?.throwIfAborted();
    if (typeof answer !== 'string' || !answer.trim()) throw this.authDeclined(state);
    if (params.kind === 'select') rememberSelection(state, answer);
    return answer;
  }

  /**
   * What an empty answer means: nothing to unwind is the human declining the
   * login itself; one question past the method select is a step back, not an
   * exit. The UI surfaces "Cancelled." when the decline reaches the caller.
   */
  private authDeclined(state: AuthPromptState): AuthorizationDeclinedError {
    if (state.selections.length > 0) {
      state.selections.pop();
      state.goingBack = true;
    }
    return new AuthorizationDeclinedError();
  }

  /** One login attempt for the provider: a key prompt, a keyless seat, or the seam's flow. */
  private async attemptProviderLogin(
    provider: string,
    signal: AbortSignal | undefined,
    prompt: (params: Record<string, unknown>, promptSignal?: AbortSignal) => Promise<string>,
    onAuth: Callbacks['onAuth'] | undefined,
  ): Promise<void> {
    // The two keyed routes prompt for a key; the two free routes seat a
    // public placeholder; everything else runs its authorization flow.
    const key = KEYED_LOGIN_REFS[provider];
    if (key) await this.seatKeyedCredential(key, prompt);
    else if (FREE_LOGIN_REFS[provider] !== undefined)
      await this.ctx.credentials.set(credentialRef(FREE_LOGIN_REFS[provider]), 'public');
    else await this.beginProviderFlow(provider, signal, prompt, onAuth);
  }

  /** Prompt for the route's API key and store what the human typed. */
  private async seatKeyedCredential(
    key: { ref: string; message: string },
    prompt: (params: Record<string, unknown>, promptSignal?: AbortSignal) => Promise<string>,
  ): Promise<void> {
    await this.ctx.credentials.set(
      credentialRef(key.ref),
      (await prompt({ kind: 'secret', message: key.message })).trim(),
    );
  }

  /** Run the route's authorization flow end to end, with the seam driving our prompts. */
  private async beginProviderFlow(
    provider: string,
    signal: AbortSignal | undefined,
    prompt: AuthPrompt,
    onAuth: Callbacks['onAuth'] | undefined,
  ): Promise<void> {
    const flow = this.authorizationFlowFor(provider);
    const method = await this.selectAuthMethod(flow, prompt);
    const result = await this.ctx.authorization.begin({
      key: flow.key,
      method,
      signal,
      interaction: {
        notify: (notice) => this.sendAuthNotice(onAuth, notice),
        prompt: (question) =>
          prompt(this.authQuestionParams(question), this.authQuestionSignal(question, signal)),
      },
    });
    this.assertFlowAuthorized(result, signal);
  }

  /** A finished flow must end authorized; anything else is a cancelled login. */
  private assertFlowAuthorized(result: { status: string }, signal: AbortSignal | undefined): void {
    signal?.throwIfAborted();
    if (result.status !== 'authorized') throw new AuthorizationDeclinedError('Login cancelled');
  }

  /** The route's authorization flow, or a refusal when it declares none. */
  private authorizationFlowFor(provider: string) {
    const flow = this.ctx.authorization
      .list()
      .find((entry) => entry.key === `llm-pi-ai/${provider}`);
    if (!flow) throw new Error(`No login method for ${provider}. Configure credentials and retry.`);
    return flow;
  }

  /** Ask which login method to use, or take the implicit one for single-method flows. */
  private async selectAuthMethod(
    flow: { label: string; methods: readonly { id: string; label: string }[] },
    prompt: (params: Record<string, unknown>, promptSignal?: AbortSignal) => Promise<string>,
  ): Promise<string> {
    if (flow.methods.length <= 1)
      return flow.methods.find((entry) => entry.id === 'oauth')?.id ?? flow.methods[0]?.id;
    return prompt({
      kind: 'select',
      message: `How would you like to log in to ${flow.label}?`,
      options: authMethodOptions(flow.methods),
    });
  }

  /** Forward one auth-seam notice to the TUI; a failed send is logged, not thrown. */
  private sendAuthNotice(onAuth: Callbacks['onAuth'] | undefined, notice: unknown): void {
    void onAuth?.('dspi/auth-notice', { ...(notice as object) }).catch((err: unknown) => {
      console.error('Failed to send auth notice:', err);
    });
  }

  /** The flow's question, reshaped for our prompt adapter. */
  private authQuestionParams(question: {
    kind: string;
    message: string;
    options?: unknown;
  }): Record<string, unknown> {
    return {
      kind: question.kind,
      message: question.message,
      ...(question.kind === 'select' ? { options: question.options } : {}),
    };
  }

  /** The question's own signal combined with the attempt's, when both exist. */
  private authQuestionSignal(
    question: { signal?: AbortSignal },
    signal: AbortSignal | undefined,
  ): AbortSignal | undefined {
    if (question.signal && signal) return AbortSignal.any([question.signal, signal]);
    return question.signal ?? signal;
  }
  /**
   * Remove saved credentials.
   *
   * Returns the credential refs that remain configured, or `undefined` when
   * there was nothing to log out of.
   */
  async logout(provider: string): Promise<string[] | undefined> {
    const source = await this.credentialSource(provider);
    if (source.kind === 'none' || source.kind === 'keyless') return undefined;
    await this.revokeProviderCredential(provider);
    const remaining: string[] = [];
    for (const ref of this.logoutCredentialRefs(provider))
      if ((await this.ctx.credentials.describe(credentialRef(ref))).configured) remaining.push(ref);
    return remaining;
  }

  /** Where the provider's credential actually lives, by route shape. */
  private logoutCredentialRefs(provider: string): readonly string[] {
    if (provider === 'deepseek-official') return ['DEEPSEEK_API_KEY'];
    if (provider === KILO_PROVIDER_ID) return [KILO_API_KEY_ENV];
    if (provider === OFM_OPENCODE_PROVIDER_ID) return ['OFM_OPENCODE_SDK_API_KEY'];
    return (
      this.ctx.llm.listConfigurableProviders().find((item) => item.provider === provider)
        ?.nativeAuth?.env ?? []
    );
  }

  /** Drop the stored credential for a provider; generic routes cancel their flow too. */
  private async revokeProviderCredential(provider: string): Promise<void> {
    if (provider === 'deepseek-official') {
      await this.ctx.credentials.unset(credentialRef('DEEPSEEK_API_KEY'));
      return;
    }
    if (provider === KILO_PROVIDER_ID) {
      await this.ctx.credentials.unset(credentialRef(KILO_API_KEY_ENV));
      return;
    }
    if (provider === OFM_OPENCODE_PROVIDER_ID) {
      await this.ctx.credentials.unset(credentialRef('OFM_OPENCODE_SDK_API_KEY'));
      return;
    }
    const key = credentialKey('llm-pi-ai', provider);
    if (!this.ctx.authorization.list().some((flow) => flow.key === key))
      throw new Error(`Unknown provider: ${provider}.`);
    this.ctx.authorization.cancel(key);
    await this.ctx.credentials.deleteRecord(key);
  }

  /**
   * Test a specific provider/model connection by sending a minimal request.
   * This is used by the model selector to verify a route works before selecting it.
   */
  async testModelConnection(
    provider: string,
    model: string,
    signal?: AbortSignal,
  ): Promise<ModelConnectionTestResult> {
    return this.withProbeActivity(signal, async (combined) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const probe = await this.probeModelStream(provider, model, combined);
        if (await this.reauthForRetry(probe.failure, attempt, combined, provider)) continue;
        if (probe.failure)
          return { ok: false, error: `[${probe.failure.code}] ${probe.failure.message}` };
        if (!probe.finished) return { ok: false, error: 'Model connection check did not finish.' };
        return { ok: true };
      }
      return { ok: false, error: 'Max retries exceeded' };
    });
  }

  /** Re-authenticate after a first-attempt auth failure; `true` means retry the probe. */

  /** Send one token and report the first-token timing plus the finish failure. */
  private async probeModelStream(
    provider: string,
    model: string,
    signal: AbortSignal,
  ): Promise<{
    firstToken?: number;
    failure?: { code: string; status?: number; message: string };
    finished: boolean;
  }> {
    const state = await this.runProbeStream({
      provider,
      model,
      sessionId: this.agent?.session?.id ?? 'test',
      signal,
    });
    return { firstToken: state.firstToken, failure: state.failure, finished: state.finished };
  }

  /**
   * One one-token probe request, folded into timing + outcome. Shared by the
   * model-connection test and the footer's connection check — both send the
   * same "Reply with OK." request and read the same chunks.
   */
  private async runProbeStream(request: {
    provider: string;
    model: string;
    sessionId: SessionId | string;
    signal: AbortSignal;
  }): Promise<ProbeState> {
    const state: ProbeState = { finished: false };
    for await (const chunk of this.ctx.llm.stream({
      provider: request.provider,
      model: request.model,
      // The probe's synthetic 'test' id and the live session id are both valid
      // at this seam; the stream only uses it for bookkeeping.
      sessionId: SessionId(request.sessionId),
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Reply with OK.' }] }],
      maxTokens: 1,
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
    }))
      this.probeChunk(chunk, state);
    return state;
  }

  /** Fold one probe chunk into the accumulated timing, usage, and outcome. */
  private probeChunk(chunk: unknown, state: ProbeState): void {
    const c = chunk as {
      type: string;
      text?: string;
      usage?: TokenUsage;
      reason?: { kind: string; failure?: { code: string; status?: number; message: string } };
    };
    if (isProbeDelta(c) && c.text) state.firstToken ??= performance.now();
    if (c.type === 'usage') state.latest = c.usage;
    if (c.type === 'finish') {
      state.finished = true;
      state.finishedAt = performance.now();
      if (c.reason?.kind === 'error' || c.reason?.kind === 'aborted')
        state.failure = c.reason.failure;
    }
  }

  /** Run one connection probe under a tracked activity. Called by the status row. */
  async probeConnection(): Promise<void> {
    return this.withProbeActivity(this.options.signal, (signal) => this.connectionProbe(signal));
  }

  /** One probe (with one auth-failure retry) that records the connection facts. */
  private async connectionProbe(signal: AbortSignal): Promise<void> {
    const current = this.agent.model.current()!;
    for (let attempt = 0; attempt < 2; attempt++) {
      const state = await this.runProbeStream({
        provider: current.provider,
        model: current.model,
        sessionId: this.agent.session.id,
        signal,
      });
      // The footer's check marks the route's auth as failed so later stats refuse;
      // the model-selector probe does not — a dead key there is not a session fault.
      if (state.failure && isAuthFailure(state.failure)) this.setAuthFailed(true);
      if (await this.reauthForRetry(state.failure, attempt, signal, current.provider)) continue;
      if (state.failure) throw new Error(`[${state.failure.code}] ${state.failure.message}`);
      if (!state.finished) throw new Error('Model connection check did not finish.');
      await this.recordConnection(state, current, signal);
      this.setAuthFailed(false);
      return;
    }
  }

  /**
   * An auth failure on the first attempt re-authenticates and asks for a retry
   * (the new credential may fix the route); `true` means "try the probe again".
   * Shared by the footer's connection check and the model-connection test.
   */
  private async reauthForRetry(
    failure: { code: string; status?: number; message: string } | undefined,
    attempt: number,
    signal: AbortSignal,
    provider: string,
  ): Promise<boolean> {
    if (!failure || !isAuthFailure(failure) || attempt !== 0) return false;
    await this.authenticate(signal, { provider, reauthenticate: true });
    return true;
  }

  /** Store the measured connection facts (window, usage, speed) for the footer. */
  private async recordConnection(
    state: { firstToken?: number; finishedAt?: number; latest?: TokenUsage },
    current: { provider: string; model: string },
    signal: AbortSignal,
  ): Promise<void> {
    const info = await this.ctx.llm.resolveModelInfo(current.provider, current.model, signal);
    const { firstToken, finishedAt, latest } = state;
    const generationMs =
      firstToken === undefined || finishedAt === undefined ? undefined : finishedAt - firstToken;
    this.connection = {
      contextWindow: info.context?.contextWindow,
      latest,
      generationMs,
      outputTokensPerSecond:
        latest && generationMs ? (latest.outputTokens * 1000) / generationMs : undefined,
    };
  }
}
