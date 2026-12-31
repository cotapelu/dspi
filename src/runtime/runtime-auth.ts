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
import { credentialRef, credentialKey } from '@deepseek-ai/dsh-credentials';
import { AuthorizationDeclinedError } from '@deepseek-ai/dsh-authorization';
import {
  KILO_PROVIDER_ID,
  KILO_DISPLAY_NAME,
  KILO_API_KEY_ENV,
} from './custom-providers/kilo-config.js';
import { OFM_OPENCODE_PROVIDER_ID } from './custom-providers/ofm-opencode-config.js';
import { ActivitySet } from './activities.ts';
import {
  authMethodOptions,
  rememberSelection,
  KEYED_LOGIN_REFS,
  FREE_LOGIN_REFS,
  type AuthPrompt,
  type AuthPromptState,
} from './runtime-utils.ts';
import type {
  AuthProvider,
  AuthorizationFlow,
  Callbacks,
  CredentialSource,
  ModelConnectionTestResult,
} from './contract.ts';
import { RuntimeAuthCredentials } from './runtime-auth-credentials.ts';
import { RuntimeAuthProbe } from './runtime-auth-probe.ts';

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

/** What the login surface renders for one authorization question: the seam's
 * wording trimmed of its trailing colon, titled with the provider's name, and
 * — for the Codex method select — relabelled in the human's terms. */
export function authPromptDisplay(
  params: Record<string, unknown>,
  providerLabel: string
): Record<string, unknown> {
  const message =
    typeof params.message === 'string' ? params.message.replace(/:\s*$/, '') : 'Login';
  const codexMethod = params.kind === 'select' && message === 'Select OpenAI Codex login method';
  if (!codexMethod) return { ...params, message, providerLabel };
  return {
    ...params,
    providerLabel,
    message: 'How would you like to log in to Codex?',
    options: codexMethodOptions(params.options as { id: string; label: string }[]),
  };
}

/** The Codex method select, relabelled from the seam's ids to the human's terms. */
function codexMethodOptions(options: readonly { id: string; label: string }[]) {
  const relabels: Record<string, [string, string]> = {
    browser: ['Open a browser', 'Log in on this computer'],
    device_code: ['Use a device code', 'Log in from another device'],
  };
  return options.map((item) => {
    const relabel = relabels[item.id];
    return relabel
      ? { ...item, label: relabel[0], description: relabel[1] }
      : { ...item, description: undefined };
  });
}

export class RuntimeAuth {
  private readonly host: AuthHost;
  private readonly credentials: RuntimeAuthCredentials;
  private readonly probe: RuntimeAuthProbe;

  constructor(host: AuthHost) {
    this.host = host;
    this.credentials = new RuntimeAuthCredentials({
      ctx: host.ctx,
      agentHandle: host.agentHandle,
      options: host.options,
    });
    this.probe = new RuntimeAuthProbe({
      ctx: host.ctx,
      options: host.options,
      agentHandle: host.agentHandle,
      activities: host.activities,
      setAuthFailed: (value) => this.setAuthFailed(value),
      authenticate: (signal, options) => this.authenticate(signal, options),
    });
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

  // ===== Credential source resolution (delegating to ./runtime-auth-credentials.ts) =====

  authProviders(): AuthProvider[] {
    return this.credentials.authProviders();
  }

  getAuthorizationFlows(): AuthorizationFlow[] {
    return this.credentials.getAuthorizationFlows();
  }

  async credentialSource(provider?: string, signal?: AbortSignal): Promise<CredentialSource> {
    return this.credentials.credentialSource(provider, signal);
  }

  async hasCredentials(provider?: string, signal?: AbortSignal) {
    return this.credentials.hasCredentials(provider, signal);
  }

  async ambientSources(provider?: string): Promise<string[]> {
    return this.credentials.ambientSources(provider);
  }

  // ===== Connection probe (delegating to ./runtime-auth-probe.ts) =====

  async testModelConnection(
    provider: string,
    model: string,
    signal?: AbortSignal
  ): Promise<ModelConnectionTestResult> {
    return this.probe.testModelConnection(provider, model, signal);
  }

  async probeConnection(): Promise<void> {
    return this.probe.probeConnection();
  }

  get connection() {
    return this.probe.connection;
  }
  set connection(value: typeof this.probe.connection) {
    this.probe.connection = value;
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
  private resolveProvider(options?: {
    provider?: string;
    onAuth?: Callbacks['onAuth'];
    reauthenticate?: boolean;
  }): string | undefined {
    const currentModel = options?.provider !== undefined ? undefined : this.agent.model.current();
    return options?.provider ?? currentModel?.provider;
  }

  async authenticate(
    signal?: AbortSignal,
    options?: {
      provider?: string;
      onAuth?: Callbacks['onAuth'];
      reauthenticate?: boolean;
    }
  ): Promise<string | undefined> {
    const provider = this.resolveProvider(options);
    if (provider === undefined) {
      // No model selected and no explicit provider — tell the user plainly.
      return 'No model selected — pick a model with /model first.';
    }
    // An explicit re-authentication skips the "already logged in" notices.
    if (!options?.reauthenticate) {
      const source = await this.credentialSource(provider, signal);
      if (source.kind === 'keyless') return `${provider} does not require credentials.`;
      // Explicit /login always reaches the prompt so the human can rotate a key,
      // even when one is already stored. A stored key is not a reason to bail.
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
    state: AuthPromptState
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
    state: AuthPromptState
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
    state: AuthPromptState
  ): Promise<string> {
    if (params.kind === 'select' && state.cursor < state.selections.length)
      return state.selections[state.cursor++];
    const answer = await onAuth?.(
      'dspi/auth-prompt',
      authPromptDisplay(params, providerLabel),
      promptSignal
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
    onAuth: Callbacks['onAuth'] | undefined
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
    prompt: (params: Record<string, unknown>, promptSignal?: AbortSignal) => Promise<string>
  ): Promise<void> {
    const answer = (await prompt({ kind: 'secret', message: key.message })).trim();
    if (answer === '') return; // keep the existing credential
    await this.ctx.credentials.set(credentialRef(key.ref), answer);
  }

  /** Run the route's authorization flow end to end, with the seam driving our prompts. */
  private async beginProviderFlow(
    provider: string,
    signal: AbortSignal | undefined,
    prompt: AuthPrompt,
    onAuth: Callbacks['onAuth'] | undefined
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
    prompt: (params: Record<string, unknown>, promptSignal?: AbortSignal) => Promise<string>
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
    signal: AbortSignal | undefined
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
}
