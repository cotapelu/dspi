/**
 * Runtime Run — extracted from Runtime class.
 * Handles the core turn execution: run, runTurn, event handling, input preparation,
 * command/skill/message paths, result building, and auth retry.
 */

import type { Context } from '@deepseek-ai/cordis';
import type { Agent, AgentHandle } from '@deepseek-ai/dsh-agent';
import type { AssistantStreamFrame } from '@deepseek-ai/dsh-agent';
import { createUserMessage } from '@deepseek-ai/dsh-llm/message';
import { contentText, isAuthFailure, type RuntimeEvent } from '../runtime-events.ts';
import { resolveCommand } from '@deepseek-ai/dsh-commands/builtin';
import type { CommandSubmitAttachment } from '@deepseek-ai/dsh-commands/types';
import { latestFailure, lastEventOf, toolEventFromSessionEvent } from './runtime.ts';
type RunOptions = import('./contract.ts').RunOptions;
type RunResult = import('./contract.ts').RunResult;
type AdmittedPromptContentPart = import('@deepseek-ai/dsh-attachment').AdmittedPromptContentPart;
type SessionEvent = import('@deepseek-ai/dsh-session').SessionEvent;
type Session = import('@deepseek-ai/dsh-session').Session;

interface RunOpening {
  commandInput: boolean;
  concurrent: boolean;
  scope: { signal: AbortSignal; release(): void } | undefined;
  events: SessionEvent[];
  state: RunState;
  disposers: (() => void)[];
}

interface RunState {
  retriedAuth: boolean;
  commandAuthDisabled: boolean;
  failure?: Error;
}

export class RuntimeRun {
  private readonly ctx: Context;
  private handle?: AgentHandle;
  private readonly toolCallArgs = new Map<string, string>();
  private readonly getHandle: () => AgentHandle | undefined;
  private readonly hasCredentialsDelegate: (
    provider: string,
    signal?: AbortSignal,
  ) => Promise<boolean>;
  private readonly authenticateDelegate: (
    signal?: AbortSignal,
    options?: { provider?: string; reauthenticate?: boolean },
  ) => Promise<string | undefined>;
  private readonly emitToolEventDelegate: (method: string, params: unknown) => void;
  private readonly waitDelegate: () => Promise<void>;
  private readonly cdDelegate: (path?: string) => Promise<string>;

  constructor(
    ctx: Context,
    getHandle: () => AgentHandle | undefined,
    hasCredentialsDelegate: (provider: string, signal?: AbortSignal) => Promise<boolean>,
    authenticateDelegate: (
      signal?: AbortSignal,
      options?: { provider?: string; reauthenticate?: boolean },
    ) => Promise<string | undefined>,
    emitToolEventDelegate: (method: string, params: unknown) => void,
    waitDelegate: () => Promise<void>,
    cdDelegate: (path?: string) => Promise<string>,
  ) {
    this.ctx = ctx;
    this.getHandle = getHandle;
    this.hasCredentialsDelegate = hasCredentialsDelegate;
    this.authenticateDelegate = authenticateDelegate;
    this.emitToolEventDelegate = emitToolEventDelegate;
    this.waitDelegate = waitDelegate;
    this.cdDelegate = cdDelegate;
  }

  private get agent(): Agent {
    const handle = this.getHandle();
    if (!handle) throw new Error('No model selected. Run /model.');
    return handle.agent;
  }

  setHandle(handle: AgentHandle): void {
    this.handle = handle;
  }

  clearHandle(): void {
    this.handle = undefined;
  }

  private owns(agent: Agent): boolean {
    const handle = this.getHandle();
    if (!handle) return false;
    if (agent === handle.agent) return true;
    const subagents = this.ctx.get('subagents');
    if (!subagents) return false;
    try {
      return subagents.rootOf(agent) === handle.agent;
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'UNAUTHORIZED'
      )
        return false;
      throw error;
    }
  }

  /** Main entry point: run a turn. */
  async run(
    text: string,
    onEvent?: (event: RuntimeEvent) => void,
    attachments: AdmittedPromptContentPart[] = [],
    options: RunOptions = {},
  ): Promise<RunResult> {
    const opening = this.beginRun(text, onEvent, options);
    try {
      return await this.runTurn(text, attachments, options, opening);
    } finally {
      opening.disposers.forEach((dispose) => dispose());
      opening.scope?.release();
    }
  }

  /**
   * Set the turn up: a command submitted while a turn streams joins it — no
   * scope of its own, no event subscriptions, no waiting for the idle it did
   * not start.
   */
  private beginRun(
    text: string,
    onEvent: ((event: RuntimeEvent) => void) | undefined,
    options: RunOptions,
  ): RunOpening {
    const commandInput = options.commands !== false && text.trimStart().startsWith('/');
    const concurrent = this.agent.status === 'running' && commandInput;
    const scope = concurrent ? undefined : this.openRunScope();
    const events: SessionEvent[] = [];
    const state = this.runState(options);
    const disposers = scope
      ? this.installRunEventHandlers(this.ctx, this.agent, onEvent, events, state)
      : [];
    return { commandInput, concurrent, scope, events, state, disposers };
  }

  /** The per-attempt state its event handlers and result builder share. */
  private runState(options: RunOptions): RunState {
    return { retriedAuth: false, commandAuthDisabled: options.authenticate === false };
  }

  /** Resolve the input, wait out the turn, and build its result. */
  private async runTurn(
    text: string,
    attachments: AdmittedPromptContentPart[],
    options: RunOptions,
    opening: RunOpening,
  ): Promise<RunResult> {
    const signal = opening.scope?.signal ?? new AbortController().signal;
    const prepared = await this.prepareRunInput(
      text,
      attachments,
      options,
      opening.commandInput,
      signal,
    );
    if (!opening.concurrent) await this.wait();
    if (opening.state.failure) throw opening.state.failure;
    return this.buildRunResult(this.agent, opening.events, prepared);
  }

  /** The abort scope one turn owns: its controller, combined signal, and release. */
  private openRunScope(): { signal: AbortSignal; release(): void } {
    const activity = new AbortController();
    const signal = this.ctx.get('runtimeOptions')?.signal
      ? AbortSignal.any([activity.signal, this.ctx.get('runtimeOptions')!.signal])
      : activity.signal;
    return {
      signal,
      release: () => {
        // Activity tracking handled by Runtime
      },
    };
  }

  /**
   * The live-event subscriptions one non-concurrent turn needs: session events
   * (folded for the UI), agent errors, assistant stream deltas, and the
   * auth-retry hook. Returns their disposers for the caller's `finally`.
   */
  private installRunEventHandlers(
    ctx: Context,
    agent: Agent,
    onEvent: ((event: RuntimeEvent) => void) | undefined,
    events: SessionEvent[],
    state: RunState,
  ): (() => void)[] {
    return [
      ctx.on('session/event', (session: Session, event: SessionEvent) =>
        this.foldSessionEvent(session, event, agent, onEvent, events),
      ),
      ctx.on('agent/error', (event) => {
        if (event.agent === agent && event.error instanceof Error) state.failure = event.error;
      }),
      ctx.on('agent/assistant-stream', (frame) => this.forwardAssistantStream(frame, onEvent)),
      this.installAuthRetryHandler(ctx, agent, state),
    ];
  }

  /**
   * The model's reasoning streams as its own deltas, exactly like the answer
   * text, so the UI can render it live (pi-style).
   */
  private forwardAssistantStream(
    event: { agent: Agent; frame: AssistantStreamFrame },
    onEvent: ((event: RuntimeEvent) => void) | undefined,
  ): void {
    const { agent: subject, frame } = event;
    if (!this.owns(subject) || frame.type !== 'chunk') return;
    const params = { sessionId: subject.session.id, attemptId: frame.attemptId };
    const chunk = frame.chunk!;
    if (chunk.type === 'reasoning-delta')
      onEvent?.({
        method: 'assistant.reasoning',
        params: { ...params, text: chunk.text, index: chunk.index },
      });
    else if (chunk.type === 'text-delta')
      onEvent?.({
        method: 'assistant.delta',
        params: { ...params, text: chunk.text, index: chunk.index },
      });
  }

  /**
   * The request-error hook: one expired token re-authenticates and retries the
   * request. A second failure (or a caller that forbade interactive auth)
   * refuses with the terminal-login hint.
   */
  private installAuthRetryHandler(ctx: Context, agent: Agent, state: RunState): () => void {
    return ctx.on('agent/request-error', async (request, next) => {
      if (request.agent !== agent || state.retriedAuth || !isAuthFailure(request.failure))
        return next();
      this.authFailed = true;
      if (state.commandAuthDisabled)
        throw new Error(
          `Login required. Run dspi login ${agent.model.current()!.provider} in a terminal first.`,
        );
      state.retriedAuth = true;
      await this.authenticate(request.signal, {
        provider: agent.model.current()!.provider,
        reauthenticate: true,
      });
      return { kind: 'retry' };
    });
  }

  /** One session event: recorded for the caller, forwarded to the UI, tool cards folded. */
  private foldSessionEvent(
    session: Session,
    event: SessionEvent,
    agent: Agent,
    onEvent: ((event: RuntimeEvent) => void) | undefined,
    events: SessionEvent[],
  ): void {
    if (
      session !== agent.session &&
      (!this.ctx.agents.get(session.id) || !this.owns(this.ctx.agents.get(session.id)!))
    )
      return;
    if (session === agent.session) events.push(event);
    onEvent?.({ method: 'session.event', params: { sessionId: session.id, event } });
    this.foldToolCard(event);
  }

  /**
   * Emit the UI card for a tool event pair. DSH logs `tool/call` (the model's
   * raw arguments string) and `tool/result` (model-facing content, failure
   * state, and the tool-private `meta` its presenter reads back); the UI turns
   * them into one card — pending on the call, settled on the result. A replayed
   * log drives the same fold.
   */
  private foldToolCard(event: SessionEvent): void {
    if (event.type !== 'tool/call' && event.type !== 'tool/result') return;
    const folded = toolEventFromSessionEvent(event, {
      isFirstCall: event.type === 'tool/call' && !this.toolCallArgs.has(String(event.data.callId)),
    });
    if (!folded) return;
    if (event.type === 'tool/call')
      this.toolCallArgs.set(String(event.data.callId), event.data.arguments);
    else this.toolCallArgs.delete(String(event.data.message.toolCallId));
    this.emitToolEvent(folded.method, folded.params);
  }

  /** The abort scope one turn owns: its controller, combined signal, and release. */
  private wait(): Promise<void> {
    return this.waitDelegate();
  }

  private authFailed = false;
  private async authenticate(
    signal?: AbortSignal,
    options?: { provider?: string; reauthenticate?: boolean },
  ): Promise<string | undefined> {
    return this.authenticateDelegate(signal, options);
  }

  /** Emit tool event to listeners. */
  private emitToolEvent(method: string, params: unknown): void {
    this.emitToolEventDelegate(method, params);
  }

  /**
   * Resolve the turn's input to either a command result, a skill's content, or
   * a plain user message — the three shapes DSH accepts, in that order.
   */
  private async prepareRunInput(
    text: string,
    attachments: AdmittedPromptContentPart[],
    options: RunOptions,
    commandInput: boolean,
    signal: AbortSignal,
  ): Promise<{ commandText?: string; commandError: boolean }> {
    // Handle /skill:name invocation: extract skill name after "skill:" prefix
    const leading = commandInput ? /^\s*\/([^\s]+)/.exec(text)?.[1] : undefined;
    const skillName = leading?.startsWith('skill:') ? leading.slice('skill:'.length) : leading;
    const skill = skillName !== undefined && (await this.isUserSkill(skillName, leading, signal));
    if (commandInput && !skill) return this.runCommandInput(text, attachments, signal);
    if (skillName !== undefined && skillName !== leading)
      await this.runSkillInput(skillName, attachments, signal);
    else await this.runMessageInput(text, attachments, signal, options);
    return { commandError: false };
  }

  /** Whether the input names a user-invocable skill rather than a command. */
  private async isUserSkill(
    skillName: string,
    leading: string | undefined,
    signal: AbortSignal,
  ): Promise<boolean> {
    if (leading === undefined || resolveCommand(leading, this.ctx.commands.list(this.agent)))
      return false;
    const skills = await this.ctx
      .get('skills')
      ?.list({ scope: this.agent, cwd: await this.cd(), signal });
    return skills?.some((s) => s.name === skillName && s.invocation.userInvocable) ?? false;
  }

  private cd(): Promise<string> {
    return this.cdDelegate();
  }

  /** The dsh command path: attachments must be images, then the command runs. */
  private async runCommandInput(
    text: string,
    attachments: AdmittedPromptContentPart[],
    signal: AbortSignal,
  ): Promise<{ commandText?: string; commandError: boolean }> {
    const agent = this.agent;
    const submitted = await this.readCommandAttachments(attachments, signal);
    const match = /^\s*\/([^\s]+)([\s\S]*)$/.exec(text)!;
    const command = resolveCommand(match[1], this.ctx.commands.list(agent));
    if (!command) throw new Error(`Unknown dsh command: /${match[1]}.`);
    const execution = await this.ctx.commands.execute(
      agent,
      `/${command.name}${match[2]}`,
      submitted,
      signal,
    );
    if (!execution) throw new Error('Command unavailable.');
    return { commandText: execution.result.text, commandError: execution.result.kind === 'error' };
  }

  /** Command inputs accept image attachments only; each is admitted as base64. */
  private async readCommandAttachments(
    attachments: AdmittedPromptContentPart[],
    signal: AbortSignal,
  ): Promise<CommandSubmitAttachment[]> {
    const submitted: CommandSubmitAttachment[] = [];
    for (const attachment of attachments) {
      if (attachment.type !== 'image')
        throw new Error('Attachments can only be sent with a message.');
      const image = await this.ctx.attachments.readImage(attachment.attachment, signal);
      submitted.push({
        type: 'image',
        data: Buffer.from(image.data).toString('base64'),
        mediaType: image.ref.mediaType,
        ...(image.ref.name ? { name: image.ref.name } : {}),
      });
    }
    return submitted;
  }

  /** The /skill:name path: inject the skill's content as the user's message. */
  private async runSkillInput(
    skillName: string,
    attachments: AdmittedPromptContentPart[],
    signal: AbortSignal,
  ): Promise<void> {
    const skillDef = await this.ctx
      .get('skills')
      ?.get(skillName, { scope: this.agent, cwd: await this.cd(), signal });
    if (!skillDef) throw new Error(`Skill not found: ${skillName}`);
    this.agent.followup(
      createUserMessage({
        content: [{ type: 'text', text: skillDef.content }, ...attachments],
        source: { kind: 'user' },
      }),
    );
  }

  /** The plain message path: the route must be logged in, then the text is sent. */
  private async runMessageInput(
    text: string,
    attachments: AdmittedPromptContentPart[],
    signal: AbortSignal,
    options: RunOptions = {},
  ): Promise<void> {
    const provider = this.agent.model.current()?.provider;
    if (provider !== undefined && !(await this.hasCredentials(provider, signal))) {
      if (options.authenticate === false) {
        throw new Error(`Login required. Run dspi login ${provider} in a terminal first.`);
      }
      throw new Error(`Not logged in to ${provider}. Run /login ${provider}.`);
    }
    this.agent.followup(
      createUserMessage({
        content: [{ type: 'text', text }, ...attachments],
        source: { kind: 'user' },
      }),
    );
  }

  private async hasCredentials(provider: string, signal?: AbortSignal): Promise<boolean> {
    return this.hasCredentialsDelegate(provider, signal);
  }

  /** The turn's outcome: response text, finish reason, and the recorded events. */
  private buildRunResult(
    agent: Agent,
    events: SessionEvent[],
    prepared: { commandText?: string; commandError: boolean },
  ): RunResult {
    const assistant = lastEventOf(events, 'assistant/message');
    const attempt = lastEventOf(events, 'assistant/attempt');
    const error = attempt && latestFailure(attempt);
    if (assistant) this.authFailed = false;
    return {
      sessionId: agent.session.id,
      finalResponse: this.runAnswer(assistant, prepared, error),
      finishReason: this.runFinishReason(
        this.runOutcomeFacts(events, assistant, attempt, error, prepared),
      ),
      events,
    };
  }

  /** The facts the finish reason is decided from, read once off the log. */
  private runOutcomeFacts(
    events: SessionEvent[],
    assistant: Extract<SessionEvent, { type: 'assistant/message' }> | undefined,
    attempt: Extract<SessionEvent, { type: 'assistant/attempt' }> | undefined,
    error: { message: string } | undefined,
    prepared: { commandText?: string; commandError: boolean },
  ) {
    const end = lastEventOf(events, 'turn/end');
    return {
      aborted: end !== undefined && end.data.reason.kind === 'aborted',
      commandError: prepared.commandError,
      error,
      assistant,
      attempt,
      prepared,
    };
  }

  /** What the turn answers with: the assistant's text, else the command's, else the error. */
  private runAnswer(
    assistant: Extract<SessionEvent, { type: 'assistant/message' }> | undefined,
    prepared: { commandText?: string; commandError: boolean },
    error?: { message: string },
  ): string {
    return assistant
      ? contentText(assistant.data.message.content)
      : (prepared.commandText ?? error?.message ?? '');
  }

  /**
   * Aborted wins; then a failed command or an attempt that errored after the
   * last assistant message; otherwise the turn completed.
   */
  private runFinishReason(facts: {
    aborted: boolean;
    commandError: boolean;
    error?: { message: string };
    assistant?: SessionEvent;
    attempt?: SessionEvent;
    prepared?: { commandText?: string; commandError: boolean };
  }): RunResult['finishReason'] {
    if (facts.aborted) return 'aborted';
    if (facts.commandError) return 'error';
    const { error, assistant, attempt } = facts;
    if (error && (!assistant || attempt!.seq > assistant.seq)) return 'error';
    return 'completed';
  }
}
