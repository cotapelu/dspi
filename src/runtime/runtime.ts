import type { Context } from '@deepseek-ai/cordis';
import type { Agent, AgentHandle, ModelSelection } from '@deepseek-ai/dsh-agent';
import {
  SessionId,
  SessionSeq,
  SessionLogOffset,
  buildForkSeed,
  type SessionEvent,
  type Session,
} from '@deepseek-ai/dsh-session';
import { createUserMessage } from '@deepseek-ai/dsh-llm/message';
import { bunFetch, shouldTunnel } from './custom-providers/ofm-provider/bun-fetch.js';
import type { ReasoningEffortId, TokenUsage, ToolCallId } from '@deepseek-ai/dsh-llm';
import { LoopMode } from './loop-mode.ts';
import type { LoopConfig, LoopStatus } from './loop-mode.ts';
import { HookHost } from './hook-host.ts';
import { VibeMode } from './vibe-mode.ts';
import type { VibeLevel } from './vibe-mode.ts';
import type { HookGrant, HookManifest } from './hook-manifest.ts';
import { credentialRef, credentialKey, type CredentialInfo } from '@deepseek-ai/dsh-credentials';
import { AuthorizationDeclinedError } from '@deepseek-ai/dsh-authorization';
import { UserQuestionError } from '@deepseek-ai/dsh-user-questions';

import type { AdmittedPromptContentPart, ImageMediaType } from '@deepseek-ai/dsh-attachment';
import type {} from '@deepseek-ai/dsh-subagent';
import type {} from '@deepseek-ai/dsh-session-query';
import type {} from '@deepseek-ai/dsh-shell';
import type ShellExecutor from '@deepseek-ai/dsh-shell';
import type { ShellRunResult } from '@deepseek-ai/dsh-shell';
import type {
  ApprovalService,
  ApprovalRequest as DshApprovalRequest,
  ApprovalPolicy,
} from '@deepseek-ai/dsh-user-approval';
import type {
  CompactionEngine,
  CompactionAgentContext,
  ManualCompactAgentContext,
  CompactionResult,
  CompactionTrigger,
} from '@deepseek-ai/dsh-compaction';
import type {
  UserQuestionService,
  AskUserQuestionRequest as DshAskUserQuestionRequest,
  AskUserQuestionAnswer as DshAskUserQuestionAnswer,
  TimedUserQuestionResult,
} from '@deepseek-ai/dsh-user-questions';

// Phase 2: High Priority services
import type McpServerManager from '@deepseek-ai/dsh-mcp-manager';
import type { McpManagedServerView, McpServerRegistration } from '@deepseek-ai/dsh-mcp-manager';
import type { McpProbeOptions, McpProbeResult } from '@deepseek-ai/dsh-mcp-client';
import type {
  SessionReferenceResolver,
  SessionReferenceCandidate,
  SessionReferenceInput,
  PreparedReferencedMessage,
  SessionReferenceMentionCandidate,
} from '@deepseek-ai/dsh-session-reference';
import type {
  GoalService,
  GoalView,
  CreateGoalRequest,
  EditGoalRequest,
  GoalRef,
  GoalBlockReason,
} from '@deepseek-ai/dsh-goal';
import type {
  ActionCards,
  ActionCardKind,
  ActionCardDecision,
  ActionCardView,
  ActionCardResult,
} from '@deepseek-ai/dsh-action-cards';
import type {
  SessionTelemetryBackend,
  SessionTelemetryRecord,
} from '@deepseek-ai/dsh-session-telemetry';
import type {
  PluginManager,
  PluginInfo,
  BundleInfo,
  PluginSpecInspection,
  PluginVersionList,
  PluginUpdateResult,
  ChangeResult,
  InstallBundleOptions,
  UpdateBundleOptions,
  ListVersionsOptions,
  InspectOptions,
  PluginEntryId,
  BundleDetail,
  PluginInstallRequestId,
  PluginInstallCancellation,
} from '@deepseek-ai/dsh-plugin-manager';
import type {
  TokenMeter,
  ContextPressureProjection,
  TokenMeasurement,
} from '@deepseek-ai/dsh-token-meter';
import type FileSystem from '@deepseek-ai/dsh-fs';
import type {
  FsTarget,
  FsInfo,
  FsWriteIntent,
  FsWriteOutcome,
  FsEditRequest,
  FsEditOutcome,
  FsDeleteOutcome,
  FsMoveOutcome,
  FsDirEntry,
  FsPathInfo,
  FsVersion,
} from '@deepseek-ai/dsh-fs';
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox';
import type { PatchHunk } from '@deepseek-ai/dsh-fs-patch';

// Phase 3: Medium Priority services
import type { Lsp, LspProvider, LspQueryRequest, LspQueryResult } from '@deepseek-ai/dsh-lsp';
import type {
  ScheduleService,
  ScheduleCatalogEntry,
  ScheduleCreateRequest,
  ScheduleListRequest,
  ScheduleListResult,
  ScheduleViewRequest,
  ScheduleViewResult,
  ScheduleDeliveryHistoryRequest,
  ScheduleDeliveryHistoryResult,
  ScheduleRunRequest,
  ScheduleRunResult,
  ScheduleEditRequest,
  ScheduleEditResult,
  ScheduleDeleteInactiveResult,
} from '@deepseek-ai/dsh-schedule';
import type {
  SessionLogDeepSeekService,
  SessionLogUploadExclusion,
} from '@deepseek-ai/dsh-session-log-deepseek';
import type ComputerUseRegistry from '@deepseek-ai/dsh-computer-use';
import type { ComputerUseProviderName } from '@deepseek-ai/dsh-computer-use/brand';
import type ConfigEditor from '@deepseek-ai/dsh-config-editor';
import type { Entry } from '@deepseek-ai/cordis-plugin-loader';
import type PluginMarket from '@deepseek-ai/dsh-plugin-market';
import type {
  MarketIndexSummary,
  MarketQuery,
  MarketSearchResult,
  MarketListingEntry,
  PluginDetail,
} from '@deepseek-ai/dsh-plugin-market';
import type {
  PtcRuntime,
  PtcRunRequest,
  PtcRunSpec,
  PtcRunResult,
} from '@deepseek-ai/dsh-ptc-runtime';

// Phase 4: Low/Optional services
import type { McpResourceRuntime, McpResourceProvider } from '@deepseek-ai/dsh-mcp-resources';
import type {
  PluginRecommendations,
  RecommendationDetails,
} from '@deepseek-ai/dsh-plugin-recommendations';
import type {
  DeepSeekAccount,
  AccountView,
  AccountDetails,
  AccountClientMetadata,
  AccountNotification,
  AccountNotificationBatch,
  AccountNotificationEvent,
  AccountNotificationId,
  AccountUpdate,
  PlatformSession,
  SignInAttemptId,
  AccountUserId,
} from '@deepseek-ai/dsh-deepseek-account';
import type {
  OfficeKit,
  OfficeKitRequest,
  OfficeKitResult,
  OfficeConversionRequest,
  OfficeFileResult,
  OfficeImagesRequest,
  OfficeImagesResult,
  OfficeRecalculationRequest,
  RenderedDocumentBytes,
  OfficeKitGeneration,
  OfficeKitPriority,
} from '@deepseek-ai/dsh-office-kit';
import type { WorkspaceFileScope } from '@deepseek-ai/dsh-api-workspace-files';

import type {} from '@deepseek-ai/dsh-plan-mode';
import type {} from '@deepseek-ai/dsh-permission-presets';
import type {} from '@deepseek-ai/dsh-working-directory';
import type {} from '@deepseek-ai/dsh-token-meter/client';
import type { CommandDescriptor, CommandSubmitAttachment } from '@deepseek-ai/dsh-commands/types';
import { resolveCommand } from '@deepseek-ai/dsh-commands/builtin';
import { randomUUID } from 'node:crypto';
import { access, readFile, stat, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { latestRequestStats } from '../utils/stats.ts';
import { readLimits, type AccountLimits } from '../utils/limits.ts';
import { MAX_FILE_SIZE, MAX_JOB_OUTPUT_LENGTH, MAX_OFM_SESSION_IDS } from '../utils/constants.ts';
import type {} from '@deepseek-ai/dsh-session-title';
import type {} from '@deepseek-ai/dsh-workspace';
import type {} from '@deepseek-ai/dsh-file-reference';
import type {} from '@deepseek-ai/dsh-skill';
import { JobId } from '@deepseek-ai/dsh-jobs';
import { formatFileMention } from '@deepseek-ai/dsh-file-reference/grammar';
import { builtinProviders } from './provider-catalog.ts';
import {
  KILO_PROVIDER_ID,
  KILO_DISPLAY_NAME,
  KILO_API_KEY_ENV,
} from './custom-providers/kilo-config.js';
import {
  OFM_KILO_PROVIDER_ID,
  OFM_KILO_DISPLAY_NAME,
  OFM_KILO_API_KEY_ENV,
} from './custom-providers/ofm-kilo-config.js';
import {
  OFM_OPENCODE_PROVIDER_ID,
  OFM_OPENCODE_DISPLAY_NAME,
} from './custom-providers/ofm-opencode-config.js';
import { gatewayHeaders, sessionFor } from './custom-providers/ofm-provider/fingerprint.js';
import { registerCommands } from './native-commands.ts';
import { ApprovalGrants, resolveApprovalOutcome } from './approvals.ts';
import { ActivitySet } from './activities.ts';
import { contentText, isAuthFailure, type RuntimeEvent } from '../runtime-events.ts';
import type {
  ToolExecutionEndParams,
  ToolExecutionStartParams,
  ToolExecutionUpdateParams,
} from '../runtime-events.ts';

/**
 * Module-level fetch wrapper, applied once at import (a second global
 * reassignment upsets the native test fixture, which reads `globalThis.fetch`
 * identity at boot): OpenCode free-tier requests ride a Bun worker (their TLS
 * gate).
 *
 * The Kilo pool is deliberately NOT stripped here. The wrapper used to drop
 * the Authorization header for every `api.kilo.ai/api/gateway` URL — but the
 * PAID `kilo` route and the keyless `ofm-kilo` lane share that exact base
 * URL, so the paid route lost its credential on every request. Keyless is a
 * property of the provider, not of the host: the free lane already drops its
 * own header (its fetch composition in ofm-provider/kilo.ts) and the
 * provider-scoped `llm-pi-ai/request-headers` hook below deletes it for
 * `ofm-kilo` only. The paid route keeps whatever credential it resolved.
 *
 * Passthrough defers to the CURRENT `globalThis.fetch` (not the one captured
 * at import), so a later monkeypatch — a test stub, or another lane wrapper
 * installed afterwards — is honoured rather than shadowed; the captured
 * original is only used when the current fetch is this very wrapper, which
 * would otherwise recurse forever.
 */
let fetchLanesWrapped = false;

function wrapFetchForLanes(): void {
  if (fetchLanesWrapped) return;
  fetchLanesWrapped = true;
  const prior = globalThis.fetch.bind(globalThis);
  const wrapper = (async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    let url: string | undefined;
    if (typeof input === 'string') {
      url = input;
    } else if (input instanceof URL) {
      url = input.href;
    } else if (input !== null && typeof input === 'object' && 'url' in input) {
      const urlValue = (input as { url?: unknown }).url;
      if (typeof urlValue === 'string') url = urlValue;
    }
    if (typeof url === 'string' && shouldTunnel(url)) return bunFetch(input, init);
    const current = globalThis.fetch;
    const base = current === wrapper ? prior : current;
    return typeof base === 'function' ? base(input, init) : prior(input, init);
  }) as typeof fetch;
  globalThis.fetch = wrapper;
}

// Apply once at module load
wrapFetchForLanes();

export { eventText, isAuthFailure } from '../runtime-events.ts';
export type { RuntimeEvent } from '../runtime-events.ts';
// The boundary contract lives in contract.ts so the TUI never imports this
// module purely for types.
export type {
  Route,
  QuestionResult,
  CredentialSource,
  RuntimeOptions,
  ApprovalRequest,
  Callbacks,
  RunResult,
  RunOptions,
  ModelRuntime,
  AutocompleteItem,
  SelectionInfo,
  EffortsInfo,
  SessionSummary,
  ForkPoint,
  JobInfo,
  JobOutput,
  AuthProvider,
  AuthorizationFlow,
  ChoiceSet,
  SessionStats,
  ModelConnectionTestResult,
  ToolDefinition,
} from './contract.ts';
import type {
  Route,
  CredentialSource,
  RuntimeOptions,
  RunOptions,
  Callbacks,
  RunResult,
  AutocompleteItem,
  SelectionInfo,
  EffortsInfo,
  SessionSummary,
  ForkPoint,
  JobInfo,
  JobOutput,
  AuthProvider,
  AuthorizationFlow,
  ChoiceSet,
  SessionStats,
  ModelConnectionTestResult,
  ToolDefinition,
  SubagentInfo,
} from './contract.ts';

function describeCredentialRef(ref: string, info: CredentialInfo): CredentialSource {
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

export class Runtime {
  readonly ctx: Context;
  readonly options: RuntimeOptions;
  private handle?: AgentHandle;
  private callbacks: Callbacks = {};
  private closing?: Promise<void>;
  private activity?: AbortController;
  /**
   * Every AbortController whose work belongs to this runtime: the running turn
   * plus any concurrent probe (a `/status` connection check). See
   * `activities.ts` — a set, so a probe cannot replace the turn's controller.
   */
  private readonly activities = new ActivitySet();
  private connection?: {
    contextWindow?: number;
    latest?: TokenUsage;
    generationMs?: number;
    outputTokensPerSecond?: number;
  };
  /**
   * Cached per-session user-message counts, keyed by session id.
   *
   * Counting reads the whole JSONL log, so listing every saved session used to
   * fan out one full read per session at once — hundreds of parallel log parses
   * on a large home. Counts are memoized (a session's own history does not
   * change while a picker is open) and the reads are bounded, which keeps the
   * session picker responsive without changing what it reports.
   */
  private readonly messageCounts = new Map<string, number>();
  private limits?: AccountLimits;
  /** Tool names the user allowed for the whole session ("always allow"). */
  private readonly approvalGrants = new ApprovalGrants();
  /** OpenCode session id per DSH conversation, so the four matching session headers are stable across a conversation. */
  private readonly ofmOpencodeSessionIds = new Map<string, string>();
  /**
   * Automatic same-session continuation. The driver is event-driven (see
   * `./loop-mode.ts`) and holds no turn authority of its own — it only declares
   * a manifest; the host below wires it.
   */
  private readonly loopMode: LoopMode;
  /**
   * The vibe profile: a system-prompt context that grants the agent latitude
   * to delegate, present only while armed (see `./vibe-mode.ts`).
   */
  private readonly vibeMode: VibeMode;
  /**
   * One facade over DSH's entire extension surface (see `./hook-host.ts`).
   *
   * Built-in features such as loop mode hold their grant here, and so does
   * every custom plugin — so a plugin's hooks are revoked by the same close
   * that stops the runtime, with no separate bookkeeping to drift.
   */
  /** The one facade over DSH's extension surface. Public so plugin loaders can hand it to custom plugins. */
  readonly hooks: HookHost;
  authFailed = false;
  constructor(ctx: Context, options: RuntimeOptions = {}) {
    this.ctx = ctx;
    this.options = options;
    this.hooks = new HookHost(ctx);
    this.loopMode = new LoopMode(ctx);
    this.hooks.grant('dspi.loop-mode', this.loopMode.manifest());
    // The vibe profile installs its prompt context on first arming, not here:
    // `systemPrompt` is a Phase 2 service and is not injected yet.
    this.vibeMode = new VibeMode(ctx);
    registerCommands(ctx);
    ctx.on('approval/request', async (request, next) => {
      if (!this.owns(request.agent)) return next();
      // A session grant short-circuits the prompt entirely.
      if (this.approvalGrants.has(request.toolName)) return 'allowed-once';
      const choice = (
        await this.callbacks.onApproval?.({
          toolName: request.toolName,
          ...(request.reason === undefined ? {} : { reason: request.reason }),
          ...(request.displayReason === undefined ? {} : { displayReason: request.displayReason }),
          ...(request.callId === undefined ? {} : { callId: String(request.callId) }),
          ...(request.signal === undefined ? {} : { signal: request.signal }),
        })
      )?.outcome;
      if (choice === undefined) return 'rejected';
      return resolveApprovalOutcome(choice, this.approvalGrants, request.toolName);
    });
    ctx.on('llm-pi-ai/request-headers', (request, headers, next) => {
      const result = next();
      if (request.provider === OFM_KILO_PROVIDER_ID) result.delete('authorization');
      if (request.provider === OFM_OPENCODE_PROVIDER_ID) {
        // Mint (and reuse) a stable OpenCode session id per DSH conversation,
        // then emit the four matching session headers the free gate checks. The
        // static UA/client/project/authorization come from the route profile.
        const seed = request.sessionId ?? 'global';
        let sessionId = this.ofmOpencodeSessionIds.get(seed);
        if (!sessionId) {
          sessionId = sessionFor(seed);
          if (this.ofmOpencodeSessionIds.size >= MAX_OFM_SESSION_IDS)
            this.ofmOpencodeSessionIds.clear();
          this.ofmOpencodeSessionIds.set(seed, sessionId as string);
        }
        for (const [key, value] of Object.entries(
          gatewayHeaders({ session: sessionId!, stream: true }),
        )) {
          const name = key.toLowerCase();
          if (name !== 'authorization' && name !== 'content-type') result.set(key, value);
        }
        result.set('authorization', 'Bearer public');
      }
      return result;
    });
    ctx.on('user-questions/request', async (request, next) => {
      if (!request.agent || !this.owns(request.agent)) return next();
      const signal = request.signal ?? options.signal ?? new AbortController().signal;
      const result = await this.callbacks.onUserQuestion?.(request, { signal });
      if (!result || 'cancelled' in result)
        throw new UserQuestionError(
          'Question cancelled',
          signal.aborted ? 'ASK_ABORTED' : 'ASK_CANCELLED',
        );
      return result;
    });
  }
  get session(): Session | undefined {
    return this.handle?.agent.session;
  }
  /** Track one unit of cancellable work for the life of this runtime. */
  private trackActivity(controller: AbortController): AbortController {
    return this.activities.add(controller);
  }
  /** Stop every in-flight request this runtime started. */
  private abortActivities(): void {
    this.activities.abortAll();
  }
  private get agent(): Agent {
    if (!this.handle) throw new Error('No model selected. Run /model.');
    return this.handle.agent;
  }
  private owns(agent: Agent) {
    if (agent === this.handle?.agent) return true;
    const subagents = this.ctx.get('subagents');
    if (!subagents || !this.handle) return false;
    try {
      return subagents.rootOf(agent) === this.handle.agent;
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

  // Event emitter for tool execution events
  private toolEventListeners = new Map<
    string,
    Set<
      (event: ToolExecutionStartParams | ToolExecutionUpdateParams | ToolExecutionEndParams) => void
    >
  >();
  /** Track tool call arguments to detect streaming updates. */
  private toolCallArgs = new Map<string, string>();

  /**
   * The owning cordis context, so consumers can subscribe to harness events
   * (for example a custom plugin) instead of the runtime having to
   * expose one method per event family.
   */
  get context(): Context {
    return this.ctx;
  }

  on(
    event: 'tool_execution_start' | 'tool_execution_update' | 'tool_execution_end',
    listener: (
      event: ToolExecutionStartParams | ToolExecutionUpdateParams | ToolExecutionEndParams,
    ) => void,
  ): () => void {
    if (!this.toolEventListeners.has(event)) {
      this.toolEventListeners.set(event, new Set());
    }
    this.toolEventListeners.get(event)!.add(listener);
    return () => {
      this.toolEventListeners.get(event)?.delete(listener);
    };
  }

  private emitToolEvent(
    event: 'tool_execution_start' | 'tool_execution_update' | 'tool_execution_end',
    data: ToolExecutionStartParams | ToolExecutionUpdateParams | ToolExecutionEndParams,
  ): void {
    this.toolEventListeners.get(event)?.forEach((listener) => {
      try {
        listener(data);
      } catch (e) {
        console.error(`Error in ${event} listener:`, e);
      }
    });
  }

  /**
   * The session log store. No DSH package declares a `sessionManager`
   * cordis key — `dsh-session-persistence` registers
   * `sessionPersistence`, and that is the only real service here. The old
   * two-step lookup always took the fallback branch, so the first read and
   * its warning log are dropped rather than repeated for nothing.
   */
  get sessionManager() {
    const persistence = this.ctx.get('sessionPersistence');
    if (persistence === undefined) throw new Error('dspi: sessionPersistence is not available');
    return persistence;
  }

  get modelRuntime() {
    return this.ctx.llm;
  }

  get routedModel(): { model: ModelSelection; thinkingLevel?: ReasoningEffortId } | undefined {
    const current = this.agent?.model?.current();
    if (!current) return undefined;
    const selection = this.selection();
    if (
      !selection ||
      current.provider !== selection.provider ||
      current.model !== selection.model
    ) {
      return { model: current, thinkingLevel: current.reasoningEffort };
    }
    return undefined;
  }

  get thinkingLevel(): string | undefined {
    return this.agent?.model?.current()?.reasoningEffort;
  }

  get contextUsage(): { percent: number | null; contextWindow?: number } | undefined {
    const session = this.session;
    if (!session) return undefined;
    const values = this.ctx.sessionProjections?.snapshot(this.agent.session, [
      'contextPressure',
    ]).values;
    const cp = values?.contextPressure;
    if (!cp) return undefined;
    const contextWindow = cp.contextWindow;
    const projected = cp.projectedTokens;
    const percent =
      contextWindow !== undefined && projected !== undefined && contextWindow > 0
        ? Math.round((projected / contextWindow) * 100)
        : null;
    return {
      percent,
      contextWindow,
    };
  }

  // ===== Critical services (Phase 1) =====

  /** Approval service for tool call permissions. */
  get approval(): ApprovalService {
    const svc = this.ctx.get('approval');
    if (!svc) throw new Error('Approval service unavailable; deferred plugins not attached yet');
    return svc as ApprovalService;
  }

  /** Compaction engine for session history summarization. */
  get compaction(): CompactionEngine {
    const svc = this.ctx.get('compaction');
    if (!svc) throw new Error('Compaction service unavailable; deferred plugins not attached yet');
    return svc as CompactionEngine;
  }

  /** User questions service for tool-facing human questions. */
  get userQuestions(): UserQuestionService {
    const svc = this.ctx.get('userQuestions');
    if (!svc)
      throw new Error('User questions service unavailable; deferred plugins not attached yet');
    return svc as UserQuestionService;
  }

  // ===== Approval wrapper methods =====

  /** Request approval for a tool call directly (bypasses callback). */
  async requestApproval(req: DshApprovalRequest): Promise<import('./contract.ts').ApprovalOutcome> {
    const outcome = await this.approval.request(req);
    // Map DSH's outcome to our local type (which adds 'allowed-always')
    if (outcome === 'unavailable') return 'cancelled';
    return outcome as import('./contract.ts').ApprovalOutcome;
  }

  /** Set the session approval policy. */
  setApprovalPolicy(policy: ApprovalPolicy): void {
    this.approval.setPolicy(this.agent, policy);
  }

  // ===== Compaction wrapper methods =====

  /** Check if compaction is needed and run it automatically. */
  async compactIfNeeded(
    trigger: CompactionTrigger,
    signal: AbortSignal,
  ): Promise<CompactionResult | null> {
    const agentContext: CompactionAgentContext = {
      session: this.agent.session,
      options: {
        provider: this.agent.model.current()?.provider,
        model: this.agent.model.current()?.model,
      },
    };
    return this.compaction.compactIfNeeded(agentContext, trigger, signal);
  }

  /** Explicitly trigger compaction now (for /compact command). */
  async compactNow(
    signal: AbortSignal,
    sourceCommandId?: string,
  ): Promise<CompactionResult | null> {
    const agentContext: ManualCompactAgentContext = {
      session: this.agent.session,
      options: {
        provider: this.agent.model.current()?.provider,
        model: this.agent.model.current()?.model,
      },
      runMaintenance: async <T>(task: (signal: AbortSignal) => Promise<T>): Promise<T> => {
        // The agent must be idle for maintenance; we use the existing activity tracking
        const activity = this.trackActivity(new AbortController());
        try {
          return await task(AbortSignal.any([signal, activity.signal]));
        } finally {
          this.activities.delete(activity);
        }
      },
    };
    return this.compaction.compactNow(agentContext, signal, sourceCommandId as any);
  }

  // ===== User Questions wrapper methods =====

  /** Ask a user question directly (tool-facing). */
  async askUserQuestion(request: DshAskUserQuestionRequest): Promise<DshAskUserQuestionAnswer> {
    return this.userQuestions.ask(request);
  }

  /** Answer a continued user question. */
  answerUserQuestion(callId: ToolCallId, answer: DshAskUserQuestionAnswer): boolean {
    return this.userQuestions.answer(this.agent, callId, answer);
  }

  /** Attach a timed wait stream for a question. */
  attachWait(callId: ToolCallId, signal: AbortSignal): AsyncIterable<{ remainingMs: number }> {
    return this.userQuestions.attachWait(this.agent, callId, signal);
  }

  /** Ask a timed user question (foreground wait). */
  async askTimedUserQuestion(
    request: DshAskUserQuestionRequest,
    callId: ToolCallId,
    timeoutMs: number,
  ): Promise<TimedUserQuestionResult> {
    return this.userQuestions.askTimed({ ...request, agent: this.agent }, callId, timeoutMs);
  }

  // ===== Phase 2: High Priority services =====

  /** MCP server manager for managing MCP servers. */
  get mcpManager(): McpServerManager {
    const svc = this.ctx.get('mcpManager');
    if (!svc) throw new Error('MCP manager unavailable; deferred plugins not attached yet');
    return svc as McpServerManager;
  }

  /**
   * Session reference resolver for cross-session references.
   *
   * `dsh-session-reference` declares the cordis key as
   * `sessionReferenceResolver`, not `sessionReference` (see
   * `lib/types/index.d.ts`). Cordis keys are the lookup contract, so a
   * misspelling silently returns `undefined` and the getter below would
   * report "not attached yet" forever.
   */
  get sessionReference(): SessionReferenceResolver {
    const svc = this.ctx.get('sessionReferenceResolver');
    if (!svc)
      throw new Error('Session reference resolver unavailable; deferred plugins not attached yet');
    return svc as SessionReferenceResolver;
  }

  /** Goal service for session goals. */
  get goals(): GoalService {
    const svc = this.ctx.get('goals');
    if (!svc) throw new Error('Goal service unavailable; deferred plugins not attached yet');
    return svc as GoalService;
  }

  /** Action cards service for interactive action cards. */
  get actionCards(): ActionCards {
    const svc = this.ctx.get('actionCards');
    if (!svc)
      throw new Error('Action cards service unavailable; deferred plugins not attached yet');
    return svc as ActionCards;
  }

  /** Session telemetry backend for event capture. */
  get sessionTelemetry(): SessionTelemetryBackend {
    const svc = this.ctx.get('sessionTelemetry');
    if (!svc)
      throw new Error('Session telemetry backend unavailable; deferred plugins not attached yet');
    return svc as SessionTelemetryBackend;
  }

  /** Plugin manager for managing profile composition. */
  get pluginManager(): PluginManager {
    const svc = this.ctx.get('pluginManager');
    if (!svc) throw new Error('Plugin manager unavailable; deferred plugins not attached yet');
    return svc as PluginManager;
  }

  /** Token meter for context pressure and token measurement. */
  get tokenMeter(): TokenMeter {
    const svc = this.ctx.get('tokenMeter');
    if (!svc) throw new Error('Token meter unavailable; deferred plugins not attached yet');
    return svc as TokenMeter;
  }

  /** Filesystem service for file operations. */
  get fs(): FileSystem {
    const svc = this.ctx.get('fs');
    if (!svc) throw new Error('Filesystem service unavailable; deferred plugins not attached yet');
    return svc as FileSystem;
  }

  // ===== MCP Manager wrapper methods =====

  /** List all managed MCP servers. */
  listMcpServers(): McpManagedServerView[] {
    return this.mcpManager.list();
  }

  /** Register a new MCP server (plugin lifetime). */
  registerMcpServer(name: string, entry: McpServerRegistration): () => void {
    return this.mcpManager.register(name, entry);
  }

  /** Watch MCP server status changes. */
  watchMcpServers(signal: AbortSignal): AsyncIterable<McpManagedServerView[]> {
    return this.mcpManager.watch(signal);
  }

  /** Restart an MCP server. */
  async restartMcpServer(name: string): Promise<void> {
    return this.mcpManager.restart(name);
  }

  /** Probe an MCP server for management surface. */
  async probeMcpServer(name: string, options?: McpProbeOptions): Promise<McpProbeResult> {
    return this.mcpManager.probe(name, options);
  }

  /** Probe an MCP server from client. */
  async probeMcpServerFromClient(name: string, signal: AbortSignal): Promise<McpProbeResult> {
    return this.mcpManager.probeFromClient(name, signal);
  }

  // ===== Session Reference wrapper methods =====

  /** List session reference candidates. */
  async listSessionReferenceCandidates(
    query?: string,
    limit?: number,
    signal?: AbortSignal,
  ): Promise<SessionReferenceCandidate[]> {
    return this.sessionReference.listCandidates(this.agent, query, limit, signal);
  }

  /** Prepare session references for a message. */
  async prepareSessionReferences(
    content: import('@deepseek-ai/dsh-llm').ContentBlock[],
    references: SessionReferenceInput[],
    route: { provider: string; model: string },
    signal?: AbortSignal,
  ): Promise<PreparedReferencedMessage> {
    return this.sessionReference.prepare(this.agent, content, references, route, signal);
  }

  /** Remote export of session reference candidates. */
  async remoteExportSessionReferenceCandidates(
    query: string,
    signal: AbortSignal,
  ): Promise<SessionReferenceMentionCandidate[]> {
    return this.sessionReference.remoteExportCandidates(this.agent, query, signal);
  }

  // ===== Goal wrapper methods =====

  /** Get current goal. */
  getGoal(): GoalView | undefined {
    return this.goals.get(this.agent);
  }

  /** Disarm current goal. */
  disarmGoal(): GoalView | undefined {
    return this.goals.disarm(this.agent);
  }

  /** Create a new goal. */
  createGoal(request: CreateGoalRequest): GoalView {
    return this.goals.create(this.agent, request);
  }

  /** Edit current goal. */
  editGoal(ref: GoalRef, request: EditGoalRequest): GoalView {
    return this.goals.edit(this.agent, ref, request);
  }

  /** Pause current goal. */
  pauseGoal(ref: GoalRef): GoalView {
    return this.goals.pause(this.agent, ref);
  }

  /** Resume current goal. */
  resumeGoal(ref: GoalRef): GoalView {
    return this.goals.resume(this.agent, ref);
  }

  /** Complete current goal. */
  completeGoal(ref: GoalRef): GoalView {
    return this.goals.complete(this.agent, ref);
  }

  /** Block current goal. */
  blockGoal(ref: GoalRef, reason: GoalBlockReason): GoalView {
    return this.goals.block(this.agent, ref, reason);
  }

  /** Clear current goal. */
  clearGoal(ref: GoalRef): GoalRef {
    return this.goals.clear(this.agent, ref);
  }

  // ===== Loop mode wrapper methods =====

  /** Arm the automatic continuation loop for the current agent. */
  startLoop(config: LoopConfig = {}): void {
    this.loopMode.start(this.agent, config);
  }

  /** Stop the loop for the current agent and withdraw any pending round. */
  stopLoop(): void {
    this.loopMode.stop(this.agent);
  }

  /** Read the loop's live status for the current agent. */
  loopStatus(): LoopStatus {
    return this.loopMode.status(this.agent);
  }

  // ===== Vibe mode wrapper methods =====

  /** Arm the vibe profile for the current agent. */
  startVibe(level: VibeLevel = 'build'): void {
    this.vibeMode.start(this.agent, level);
  }

  /** Stop the vibe profile for the current agent. */
  stopVibe(): void {
    this.vibeMode.stop(this.agent);
  }

  /** Read the vibe profile's live status for the current agent. */
  vibeStatus(): { enabled: boolean; level: VibeLevel } {
    return this.vibeMode.status(this.agent);
  }

  // ===== Hook host wrapper methods =====

  /**
   * Grant one plugin's hook manifest and return its handle.
   *
   * This is the single door a custom plugin walks through: whatever the
   * manifest declares — events across all four dispatch modes, tools, prompt
   * sections, projections, providers, commands, cards, service registrations —
   * is wired here and revoked by `dispose()` on the returned handle, or by
   * {@link revokeHooks} when the runtime shuts down.
   */
  grantHooks(id: string, manifest: HookManifest): HookGrant {
    return this.hooks.grant(id, manifest);
  }

  /** Revoke one plugin's grant, undoing everything it registered. */
  revokeHooks(id: string): void {
    this.hooks.revoke(id);
  }

  /** Audit trail of live grants, for `/debug` and `docs/HOOKS.md`. */
  hookAudit(): readonly {
    id: string;
    events: readonly string[];
    registrations: readonly string[];
    rawContext: boolean;
    at: number;
  }[] {
    return this.hooks.auditTrail();
  }

  // ===== Action Cards wrapper methods =====

  /** Register an action card kind. */
  registerActionCardKind<Details>(kind: ActionCardKind<Details>): () => void {
    return this.actionCards.register(kind);
  }

  /** Record an action card decision. */
  recordActionCardDecision(decision: ActionCardDecision): void {
    this.actionCards.record(this.agent, decision);
  }

  /** View action cards for a session. */
  viewActionCards(session: Session): ActionCardView {
    return this.actionCards.view(session);
  }

  /** Act on an action card. */
  async actOnActionCard(
    callId: ToolCallId,
    verb: string,
    payload?: Record<string, import('@deepseek-ai/dsh-util-values').JsonValue>,
  ): Promise<ActionCardResult> {
    return this.actionCards.act(this.agent, callId, verb, payload);
  }

  // ===== Session Telemetry wrapper methods =====

  /** Emit a telemetry record. */
  emitTelemetry(record: SessionTelemetryRecord): void {
    this.sessionTelemetry.emit(record);
  }

  /** Flush telemetry backend. */
  flushTelemetry(): void {
    this.sessionTelemetry.flush?.();
  }

  /** Shutdown telemetry backend. */
  async shutdownTelemetry(): Promise<void> {
    return this.sessionTelemetry.shutdown();
  }

  // ===== Plugin Manager wrapper methods =====

  /** Read bundle detail. */
  async readBundleDetail(
    name: string,
    language: string,
    options?: { npmFileSources?: import('@deepseek-ai/dsh-plugin-detail/types').NpmFileSource[] },
  ): Promise<BundleDetail> {
    return this.pluginManager.readBundleDetail(name, language, options);
  }

  /** List version exemptions. */
  listVersionExemptions(): { exemptions: Record<string, string[]>; warnings: string[] } {
    return this.pluginManager.listVersionExemptions();
  }

  /** Set version exemption. */
  async setVersionExemption(
    packageVersion: string,
    runtimeVersion: string,
    enabled: boolean,
    acceptRisk?: boolean,
  ): Promise<ChangeResult> {
    return this.pluginManager.setVersionExemption(
      packageVersion,
      runtimeVersion,
      enabled,
      acceptRisk,
    );
  }

  /** List plugins. */
  async listPlugins(): Promise<PluginInfo[]> {
    return this.pluginManager.listPlugins();
  }

  /** List bundles. */
  async listBundles(): Promise<BundleInfo[]> {
    return this.pluginManager.listBundles();
  }

  /** Inspect a plugin spec. */
  async inspectPlugin(
    spec: string,
    options?: InspectOptions,
    signal?: AbortSignal,
  ): Promise<PluginSpecInspection> {
    return this.pluginManager.inspect(spec, options, signal);
  }

  /** List plugin versions. */
  async listPluginVersions(
    name: string,
    options?: ListVersionsOptions,
    signal?: AbortSignal,
  ): Promise<PluginVersionList> {
    return this.pluginManager.listVersions(name, options, signal);
  }

  /** Update a bundle. */
  async updateBundle(
    name: string,
    version: string,
    options?: UpdateBundleOptions,
  ): Promise<PluginUpdateResult> {
    return this.pluginManager.updateBundle(name, version, options);
  }

  /** Install a bundle. */
  async installBundle(spec: string, options?: InstallBundleOptions): Promise<ChangeResult> {
    return this.pluginManager.installBundle(spec, options);
  }

  /** Wait for installation. */
  async waitForInstall(requestId: PluginInstallRequestId): Promise<ChangeResult | null> {
    return this.pluginManager.waitForInstall(requestId);
  }

  /** Cancel installation. */
  async cancelInstall(requestId: PluginInstallRequestId): Promise<PluginInstallCancellation> {
    return this.pluginManager.cancelInstall(requestId);
  }

  /** Remove a bundle. */
  async removeBundle(name: string): Promise<ChangeResult> {
    return this.pluginManager.removeBundle(name);
  }

  /** Set plugin enabled. */
  async setPluginEnabled(id: PluginEntryId, enabled: boolean): Promise<ChangeResult> {
    return this.pluginManager.setPluginEnabled(id, enabled);
  }

  /** Set bundle enabled. */
  async setBundleEnabled(name: string, enabled: boolean): Promise<ChangeResult> {
    return this.pluginManager.setBundleEnabled(name, enabled);
  }

  // ===== Token Meter wrapper methods =====

  /** Get context pressure. */
  getContextPressure(): Pick<ContextPressureProjection, 'pressureTokens' | 'contextWindow'> {
    return this.tokenMeter.contextPressure(this.agent.session);
  }

  /** Measure token usage. */
  measureTokens(requestHeader?: import('@deepseek-ai/dsh-session').EpochHeader): TokenMeasurement {
    return this.tokenMeter.measure(this.agent.session, requestHeader);
  }

  /** Estimate message tokens. */
  estimateMessageTokens(message: import('@deepseek-ai/dsh-llm').Message): number {
    return this.tokenMeter.estimateMessage(message);
  }

  // ===== Filesystem wrapper methods =====

  /** Watch a file or directory. */
  async watchFs(
    target: FsTarget,
    changed: (error?: Error) => void,
    signal: AbortSignal,
  ): Promise<() => Promise<void>> {
    return this.fs.watch(target, changed, signal);
  }

  /** Resolve a path to FsTarget. */
  async resolveFsPath(
    path: string,
    opts?: { cwd?: string; signal?: AbortSignal },
  ): Promise<FsTarget> {
    return this.fs.resolve(path, opts);
  }

  /** Get process path for a target. */
  processFsPath(target: FsTarget): string {
    return this.fs.processPath(target);
  }

  /** Get process path from host path. */
  processFsPathFromHostPath(hostPath: string): string | undefined {
    return this.fs.processPathFromHostPath(hostPath);
  }

  /** Get file URL for a target. */
  fileUrl(target: FsTarget): string {
    return this.fs.fileUrl(target);
  }

  /** Check if parent contains child. */
  containsFs(parent: FsTarget, child: FsTarget): boolean {
    return this.fs.contains(parent, child);
  }

  /** Stat a target. */
  async statFs(target: FsTarget, signal?: AbortSignal): Promise<FsInfo | undefined> {
    return this.fs.stat(target, signal);
  }

  /** Lstat a path. */
  async lstatFs(
    path: string,
    opts?: { cwd?: string },
    signal?: AbortSignal,
  ): Promise<FsPathInfo | undefined> {
    return this.fs.lstat(path, opts, signal);
  }

  /** Read text file. */
  async readTextFs(target: FsTarget, signal?: AbortSignal): Promise<string> {
    return this.fs.readText(target, signal);
  }

  /** Stream text file. */
  async streamTextFs(target: FsTarget, signal?: AbortSignal): Promise<AsyncIterable<string>> {
    return this.fs.streamText(target, signal);
  }

  /** Read bytes with max cap. */
  async readBytesFs(
    target: FsTarget,
    signal: AbortSignal | undefined,
    maxBytes: number,
  ): Promise<Uint8Array> {
    return this.fs.readBytes(target, signal, maxBytes);
  }

  /** Read byte range. */
  async readByteRangeFs(
    target: FsTarget,
    range: { offset: number; length: number },
    signal?: AbortSignal,
  ): Promise<Uint8Array> {
    return this.fs.readByteRange(target, range, signal);
  }

  /** List directory. */
  async listDirFs(target: FsTarget, signal?: AbortSignal): Promise<FsDirEntry[]> {
    return this.fs.listDir(target, signal);
  }

  /** Write text file. */
  async writeTextFs(
    target: FsTarget,
    content: string,
    expected?: FsWriteIntent,
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsWriteOutcome> {
    return this.fs.writeText(target, content, expected, signal, sandboxPolicy);
  }

  /** Edit text file. */
  async editTextFs(
    target: FsTarget,
    edit: FsEditRequest,
    expected?: { version: FsVersion },
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsEditOutcome> {
    return this.fs.editText(target, edit, expected, signal, sandboxPolicy);
  }

  /** Patch text file. */
  async patchTextFs(
    target: FsTarget,
    hunks: readonly PatchHunk[],
    expected?: { version: FsVersion },
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsEditOutcome> {
    return this.fs.patchText(target, hunks, expected, signal, sandboxPolicy);
  }

  /** Delete file. */
  async deleteFileFs(
    target: FsTarget,
    expected?: { version: FsVersion },
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsDeleteOutcome> {
    return this.fs.deleteFile(target, expected, signal, sandboxPolicy);
  }

  /** Move file. */
  async moveFileFs(
    source: FsTarget,
    destination: FsTarget,
    options: {
      hunks?: readonly PatchHunk[];
      expectedSource?: { version: FsVersion };
      expectedDestination?: FsWriteIntent;
    },
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsMoveOutcome> {
    return this.fs.moveFile(source, destination, options, signal, sandboxPolicy);
  }

  // ===== Phase 3: Medium Priority services =====

  /**
   * LSP service for language server queries.
   *
   * Deliberately NOT part of this profile: `ctx.lsp` is registered by a
   * *provider* (`@deepseek-ai/dsh-lsp-stdio`), and its `servers` config must
   * name at least one real language-server executable — an empty dict is
   * rejected at load, so there is no zero-config way to mount it. Waiting for
   * it in `RUNTIME_SERVICE_NAMES` would block boot forever, so it stays lazy
   * and this getter tells the caller why it will never appear.
   */
  get lsp(): Lsp {
    const svc = this.ctx.get('lsp');
    if (!svc)
      throw new Error(
        'LSP service not mounted: this profile has no dsh-lsp-stdio provider row (one needs a language-server command per workspace)',
      );
    return svc as Lsp;
  }

  /** Schedule service for reminders and recurring tasks. */
  get schedule(): ScheduleService {
    const svc = this.ctx.get('schedule');
    if (!svc) throw new Error('Schedule service unavailable; deferred plugins not attached yet');
    return svc as ScheduleService;
  }

  /** Session log DeepSeek service for incremental log uploads. */
  get sessionLogDeepSeek(): SessionLogDeepSeekService {
    const svc = this.ctx.get('sessionLogDeepSeek');
    if (!svc)
      throw new Error(
        'Session log DeepSeek service unavailable; deferred plugins not attached yet',
      );
    return svc as SessionLogDeepSeekService;
  }

  /** Computer use registry for computer use providers. */
  get computerUse(): ComputerUseRegistry {
    const svc = this.ctx.get('computerUse');
    if (!svc)
      throw new Error('Computer use registry unavailable; deferred plugins not attached yet');
    return svc as ComputerUseRegistry;
  }

  /** Config editor for persistent profile configuration edits. */
  get configEditor(): ConfigEditor {
    const svc = this.ctx.get('configEditor');
    if (!svc) throw new Error('Config editor unavailable; deferred plugins not attached yet');
    return svc as ConfigEditor;
  }

  /** Plugin market for browsing and installing plugins. */
  get pluginMarket(): PluginMarket {
    const svc = this.ctx.get('pluginMarket');
    if (!svc) throw new Error('Plugin market unavailable; deferred plugins not attached yet');
    return svc as PluginMarket;
  }

  /** PTC runtime for executing model-written programs. */
  get ptcRuntime(): PtcRuntime {
    const svc = this.ctx.get('ptcRuntime');
    if (!svc) throw new Error('PTC runtime unavailable; deferred plugins not attached yet');
    return svc as PtcRuntime;
  }

  // ===== LSP wrapper methods =====

  /** Register an LSP provider. */
  registerLspProvider(provider: LspProvider): () => void {
    return this.lsp.registerProvider(provider);
  }

  /** Query LSP servers. */
  async queryLsp(request: LspQueryRequest, signal?: AbortSignal): Promise<LspQueryResult> {
    return this.lsp.query(request, signal);
  }

  // ===== Schedule wrapper methods =====

  /** Get delivery limits. */
  deliveryLimits(): { readonly newSessionIntervalSeconds: number } {
    return this.schedule.deliveryLimits();
  }

  /** Create a schedule task (remote). */
  async createScheduleRemote(
    request: ScheduleCreateRequest,
    signal?: AbortSignal,
  ): Promise<ScheduleCatalogEntry> {
    return this.schedule.remoteCreate(request, signal);
  }

  /** Create a schedule task. */
  async createSchedule(
    request: ScheduleCreateRequest,
    actorSessionId?: string,
    signal?: AbortSignal,
  ): Promise<ScheduleCatalogEntry> {
    return this.schedule.create(request, actorSessionId as any, signal);
  }

  /** List schedule tasks. */
  async listSchedule(request?: ScheduleListRequest): Promise<ScheduleListResult> {
    return this.schedule.list(request);
  }

  /** List schedule tasks (remote). */
  async listScheduleRemote(request: ScheduleListRequest): Promise<ScheduleListResult> {
    return this.schedule.remoteList(request);
  }

  /** Get all schedule tasks. */
  async catalogSchedule(): Promise<ScheduleCatalogEntry[]> {
    return this.schedule.catalog();
  }

  /** View a schedule task. */
  async viewSchedule(request: ScheduleViewRequest): Promise<ScheduleViewResult> {
    return this.schedule.view(request);
  }

  /** Get schedule history. */
  async historySchedule(
    request: ScheduleDeliveryHistoryRequest,
  ): Promise<ScheduleDeliveryHistoryResult> {
    return this.schedule.history(request);
  }

  /** Get schedule history (remote). */
  async historyScheduleRemote(
    request: ScheduleDeliveryHistoryRequest,
  ): Promise<ScheduleDeliveryHistoryResult> {
    return this.schedule.remoteHistory(request);
  }

  /** Run a schedule task now. */
  async runSchedule(request: ScheduleRunRequest, signal?: AbortSignal): Promise<ScheduleRunResult> {
    return this.schedule.run(request, signal);
  }

  /** Delete inactive schedule tasks. */
  async deleteInactiveSchedule(): Promise<ScheduleDeleteInactiveResult> {
    return this.schedule.deleteInactive();
  }

  /** Edit a schedule task (remote). */
  async editScheduleRemote(
    request: ScheduleEditRequest,
    signal?: AbortSignal,
  ): Promise<ScheduleEditResult> {
    return this.schedule.remoteEdit(request, signal);
  }

  /** Edit a schedule task. */
  async editSchedule(
    request: ScheduleEditRequest,
    actorSessionId?: string,
    signal?: AbortSignal,
  ): Promise<ScheduleEditResult> {
    return this.schedule.edit(request, actorSessionId as any, signal);
  }

  // ===== Session Log DeepSeek wrapper methods =====

  /** Register an exclusion for session log upload. */
  registerSessionLogExclusion(exclude: SessionLogUploadExclusion): () => Promise<void> {
    return this.sessionLogDeepSeek.registerExclusion(exclude);
  }

  // ===== Computer Use wrapper methods =====

  /** Get registered computer use provider name. */
  getComputerUseProviderName(): string | undefined {
    return this.computerUse.providerName;
  }

  /** Register a computer use provider. */
  async registerComputerUseProvider(name: ComputerUseProviderName): Promise<() => Promise<void>> {
    return this.computerUse.register(name);
  }

  // ===== Config Editor wrapper methods =====

  /** Get config editor document path. */
  getConfigEditorDocumentPath(): string {
    return this.configEditor.documentPath;
  }

  /** Get config editor entries. */
  getConfigEditorEntries(): Entry[] {
    return this.configEditor.entries();
  }

  /** Get config editor configuration. */
  getConfigEditorConfiguration(): Array<{
    entry: Entry;
    inherited: Record<string, unknown>;
    override: Record<string, unknown>;
  }> {
    return this.configEditor.configuration();
  }

  /** Edit config editor entry. */
  async editConfigEditor(
    entry: Entry,
    change: (
      current: Record<string, unknown>,
      inherited: Record<string, unknown>,
    ) => Record<string, unknown>,
  ): Promise<void> {
    return this.configEditor.edit(entry, change);
  }

  // ===== Plugin Market wrapper methods =====

  /** List plugin market indexes. */
  listPluginMarketIndexes(): MarketIndexSummary[] {
    return this.pluginMarket.listIndexes();
  }

  /** Set plugin market indexes. */
  async setPluginMarketIndexes(urls: string[]): Promise<void> {
    return this.pluginMarket.setIndexes(urls);
  }

  /** Search plugin market. */
  async searchPluginMarket(url: string, query: MarketQuery): Promise<MarketSearchResult> {
    return this.pluginMarket.search(url, query);
  }

  /** Get plugin market entry. */
  async getPluginMarketEntry(url: string, name: string): Promise<MarketListingEntry | undefined> {
    return this.pluginMarket.entry(url, name);
  }

  /** Read plugin market entry detail. */
  async readPluginMarketEntryDetail(
    url: string,
    name: string,
    version: string,
    language: string,
    options?: {
      refresh?: boolean;
      npmFileSources?: import('@deepseek-ai/dsh-plugin-detail/types').NpmFileSource[];
    },
  ): Promise<PluginDetail> {
    return this.pluginMarket.readEntryDetail(url, name, version, language, options);
  }

  // ===== PTC Runtime wrapper methods =====

  /** Get PTC runtime language. */
  getPtcRuntimeLanguage(): string {
    return this.ptcRuntime.language;
  }

  /** Get PTC runtime isolation. */
  getPtcRuntimeIsolation(): string {
    return this.ptcRuntime.isolation;
  }

  /** Get PTC runtime program format. */
  getPtcRuntimeProgramFormat(): import('@deepseek-ai/dsh-ptc-runtime').PtcProgramFormat {
    return this.ptcRuntime.programFormat;
  }

  /** Get PTC runtime retains state. */
  getPtcRuntimeRetainsState(): boolean {
    return this.ptcRuntime.retainsState;
  }

  /** Release PTC runtime owner. */
  async releasePtcRuntime(owner: object): Promise<void> {
    return this.ptcRuntime.release(owner);
  }

  /** Get PTC runtime execution instructions. */
  getPtcRuntimeExecutionInstructions(): string {
    return this.ptcRuntime.executionInstructions;
  }

  /** Get PTC runtime sandbox mode. */
  getPtcRuntimeSandboxMode(): import('@deepseek-ai/dsh-sandbox').SandboxMode | undefined {
    return this.ptcRuntime.sandboxMode;
  }

  /** Get PTC runtime timeout. */
  getPtcRuntimeTimeout(): { defaultMs: number; maxMs: number } | undefined {
    return this.ptcRuntime.timeout;
  }

  /** Resolve PTC run request. */
  resolvePtcRuntime(request: PtcRunRequest): PtcRunSpec {
    return this.ptcRuntime.resolve(request);
  }

  /** Run PTC runtime. */
  async runPtcRuntime(spec: PtcRunSpec): Promise<PtcRunResult> {
    return this.ptcRuntime.run(spec);
  }

  // ===== Phase 4: Low/Optional services =====

  /** MCP resources service for resource tools. */
  get mcpResources(): McpResourceRuntime {
    const svc = this.ctx.get('mcpResources');
    if (!svc) throw new Error('MCP resources unavailable; deferred plugins not attached yet');
    return svc as McpResourceRuntime;
  }

  /** Plugin recommendations for official plugin cards. */
  get pluginRecommendations(): PluginRecommendations {
    const svc = this.ctx.get('pluginRecommendations');
    if (!svc)
      throw new Error('Plugin recommendations unavailable; deferred plugins not attached yet');
    return svc as PluginRecommendations;
  }

  /** DeepSeek account service for profile, balance, notifications. */
  get deepseekAccount(): DeepSeekAccount {
    const svc = this.ctx.get('deepseekAccount');
    if (!svc) throw new Error('DeepSeek account unavailable; deferred plugins not attached yet');
    return svc as DeepSeekAccount;
  }

  /** Office Kit for document conversion, rendering, recalculation. */
  get officeKit(): OfficeKit {
    const svc = this.ctx.get('officeKit');
    if (!svc) throw new Error('Office Kit unavailable; deferred plugins not attached yet');
    return svc as OfficeKit;
  }

  // ===== MCP Resources wrapper methods =====

  /** Register an MCP resource provider. */
  registerMcpResourceProvider(server: string, provider: McpResourceProvider): () => void {
    return this.mcpResources.register(server, provider);
  }

  // ===== Plugin Recommendations wrapper methods =====

  /** Describe a plugin recommendation card. */
  async describePluginRecommendation(callId: ToolCallId): Promise<RecommendationDetails> {
    return this.pluginRecommendations.describe(this.agent, callId);
  }

  // ===== DeepSeek Account wrapper methods =====

  /** Get account state. */
  async getAccountState(): Promise<AccountView> {
    return this.deepseekAccount.getState();
  }

  /** Get platform profile. */
  async getAccountProfile(
    client: AccountClientMetadata,
  ): Promise<AccountDetails['profile'] | null> {
    return this.deepseekAccount.getProfile(client);
  }

  /** Get account balance. */
  async getAccountBalance(
    client: AccountClientMetadata,
  ): Promise<AccountDetails['balance'] | null> {
    return this.deepseekAccount.getBalance(client);
  }

  /** Get account notifications. */
  async getAccountNotifications(
    client: AccountClientMetadata,
  ): Promise<AccountNotificationBatch | null> {
    return this.deepseekAccount.getNotifications(client);
  }

  /** Get notification content. */
  async getAccountNotificationContent(
    id: AccountNotificationId,
    client: AccountClientMetadata,
  ): Promise<AccountNotification | null> {
    return this.deepseekAccount.getNotificationContent(id, client);
  }

  /** Report notification event. */
  async reportAccountNotificationEvent(
    id: AccountNotificationId,
    event: AccountNotificationEvent,
    client: AccountClientMetadata,
  ): Promise<boolean> {
    return this.deepseekAccount.reportNotificationEvent(id, event, client);
  }

  /** Reject token. */
  async rejectAccountToken(token: string): Promise<void> {
    return this.deepseekAccount.rejectToken(token);
  }

  /** Get device identity. */
  async getAccountDeviceIdentity(): Promise<{
    deviceId?: string;
    userId?: AccountUserId;
    osVersion: string;
  }> {
    return this.deepseekAccount.getDeviceIdentity();
  }

  /** Get platform session. */
  async getAccountPlatformSession(): Promise<PlatformSession | null> {
    return this.deepseekAccount.getPlatformSession();
  }

  /** Start sign in. */
  async startAccountSignIn(
    client: AccountClientMetadata,
    callbackOrigin: string,
    loginSource: 'web' | 'desktop',
  ): Promise<AccountView> {
    return this.deepseekAccount.startSignIn(client, callbackOrigin, loginSource);
  }

  /** Cancel sign in. */
  async cancelAccountSignIn(attemptId: SignInAttemptId): Promise<AccountView> {
    return this.deepseekAccount.cancelSignIn(attemptId);
  }

  /** Sign out. */
  async signOutAccount(client: AccountClientMetadata): Promise<AccountView> {
    return this.deepseekAccount.signOut(client);
  }

  /** Check running account tasks. */
  hasRunningAccountTasks(): boolean {
    return this.deepseekAccount.hasRunningAccountTasks();
  }

  /** Watch account expiry. */
  watchAccountExpiry(signal: AbortSignal): AsyncIterable<'session-expired'> {
    return this.deepseekAccount.watchExpiry(signal);
  }

  /** Watch account state. */
  watchAccount(
    signal: AbortSignal,
    includeIdentityChanges?: boolean,
  ): AsyncIterable<AccountUpdate> {
    return this.deepseekAccount.watch(signal, includeIdentityChanges);
  }

  /** Watch account state (simple). */
  watchAccountState(signal: AbortSignal): AsyncIterable<AccountUpdate> {
    return this.deepseekAccount.watchState(signal);
  }

  // ===== Office Kit wrapper methods =====

  /** Convert Office document to PDF. */
  async convertOfficeKit(
    request: OfficeKitRequest,
    signal?: AbortSignal,
  ): Promise<OfficeKitResult> {
    return this.officeKit.convert(request, signal);
  }

  /** Render Office document as images. */
  async renderOfficeKitImages(
    request: OfficeImagesRequest,
    signal?: AbortSignal,
  ): Promise<OfficeImagesResult> {
    return this.officeKit.renderImages(request, signal);
  }

  /** Convert Office document to another format. */
  async convertOfficeKitTo(
    request: OfficeConversionRequest,
    signal?: AbortSignal,
  ): Promise<OfficeFileResult> {
    return this.officeKit.convertTo(request, signal);
  }

  /** Recalculate Office workbook. */
  async recalculateOfficeKit(
    request: OfficeRecalculationRequest,
    signal?: AbortSignal,
  ): Promise<OfficeFileResult> {
    return this.officeKit.recalculate(request, signal);
  }

  /** Render Office file via workspace scope. */
  async renderOfficeKitFile(
    workspaceFileScope: WorkspaceFileScope,
    path: string,
    priority: OfficeKitPriority,
    signal: AbortSignal,
  ): Promise<RenderedDocumentBytes> {
    return this.officeKit.render(workspaceFileScope, path, priority, signal);
  }

  /** Get Office Kit generation. */
  async getOfficeKitGeneration(signal: AbortSignal): Promise<OfficeKitGeneration> {
    return this.officeKit.getGeneration(signal);
  }

  /**
   * Run a local shell command through DSH's executor, so the profile's sandbox
   * policy applies exactly as it does to the agent's own bash tool. Resolves
   * with the foreground result (exit code, captured output, truncation facts).
   * Throws when no shell service is mounted (the deferred rows have not
   * attached yet).
   */
  async shell(
    command: string,
    options: { timeoutMs?: number; signal?: AbortSignal } = {},
  ): Promise<ShellRunResult> {
    // The unchecked accessor: this plugin does not inject `shell` (only the
    // agent's bash tool consumes it), and an unmounted service must read as
    // undefined rather than throwing.
    const executor = this.ctx.get('shell') as ShellExecutor | undefined;
    if (!executor) throw new Error('Shell executor is unavailable; is the tool set loaded?');
    const spec = executor.resolve({ command, ...options });
    const execution = await executor.execute(spec);
    return await execution.result();
  }

  getToolDefinition(name: string): ToolDefinition | undefined {
    const tools = this.ctx.tools;
    if (!tools) return undefined;
    const tool = tools.get(name);
    if (!tool) return undefined;
    return {
      name: tool.name ?? name,
      description: tool.description,
      parameters: tool.parameters,
    };
  }
  private selectModel(agent: Agent, route: Route) {
    const previous = agent.model.current();
    const reasoningEffort =
      this.options.reasoningEffort ??
      (previous?.provider === route.provider && previous.model === route.model
        ? previous.reasoningEffort
        : undefined) ??
      (route.provider === OFM_KILO_PROVIDER_ID ? 'high' : undefined);
    agent.model.select({
      ...route,
      ...(reasoningEffort
        ? { reasoningEffort: reasoningEffort as unknown as ReasoningEffortId }
        : {}),
    });
  }
  async open(route: Route, callbacks: Callbacks = {}) {
    const ctx = this.ctx;
    this.connection = undefined;
    this.limits = undefined;
    const agentOptions = {
      ...route,
      ...(this.options.reasoningEffort ? { reasoningEffort: this.options.reasoningEffort } : {}),
    };
    await ctx.llm.resolveCallConfig(agentOptions);
    if (callbacks.resume !== undefined && this.session?.id === callbacks.resume) {
      this.selectModel(this.agent, route);
      this.callbacks = callbacks;
      this.authFailed = false;
      return this.agent.session.id;
    }
    if (callbacks.resume) {
      if (ctx.get('workspaceRegistry')?.archivedSessionIds.includes(SessionId(callbacks.resume)))
        throw new Error('Session is archived. Run /restore.');
      const record = await ctx.get('sessionPersistence')?.stat(SessionId(callbacks.resume));
      if (record?.header.origin === 'subagent')
        throw new Error('Resume the root session instead of a subagent.');
    }
    await this.close();
    this.callbacks = callbacks;
    this.authFailed = false;
    this.handle = callbacks.resume
      ? await ctx.agents.resume({
          resumeSessionId: SessionId(callbacks.resume),
          agentOptions,
          setup: (_scope, agent) => this.selectModel(agent, route),
        })
      : await ctx.agents.create({
          sessionId: SessionId('session-' + randomUUID().replaceAll('-', '')),
          meta: { cwd: this.options.cwd },
          agentOptions,
        });
    return this.agent.session.id;
  }
  async efforts(): Promise<EffortsInfo> {
    const current = this.agent.model.current()!;
    const info = await this.ctx.llm.resolveModelInfo(current.provider, current.model);
    return {
      current: current.reasoningEffort ?? 'default',
      defaultEffort: info.reasoning?.defaultEffort,
      options: (info.reasoning?.efforts ?? []).map((e) => e.id),
    };
  }
  /** The current route and effort, suitable for persisting as a preference. */
  selection(): SelectionInfo | undefined {
    const current = this.agent.model.current();
    return current
      ? {
          provider: current.provider,
          model: current.model,
          ...(current.reasoningEffort ? { effort: current.reasoningEffort } : {}),
        }
      : undefined;
  }
  async history(): Promise<SessionEvent[]> {
    return [...this.agent.session.snapshotEvents()];
  }
  async sessions() {
    const query = this.ctx.get('sessionQuery');
    if (!query) throw new Error('Session history is unavailable.');
    const workspace = this.ctx.get('workspaceRegistry');
    const cache = this.ctx.get('sessionProjectionCache');
    const records = (await query.listSessions()).filter(
      (record) => record.persisted && record.header.origin !== 'subagent',
    );
    const titles = new Map<string, string>();
    const missing: SessionId[] = [];
    for (const record of records) {
      const cached =
        cache?.cachedSnapshot(record.header, ['title']) ??
        cache?.cachedPredecessorTitle(record.header);
      const title = cached?.values.title;
      // The projection's init state is `null`: a checkpoint written before the
      // first `session/title` event has a usable row but no title to show, so
      // fall through to the authoritative log instead of hiding the title.
      if (typeof title === 'string' && title) titles.set(record.header.id, title);
      else missing.push(record.header.id);
    }
    if (missing.length) {
      const snapshots = await query.readTitleSnapshots(missing);
      for (const snapshot of snapshots)
        if (snapshot.status === 'fulfilled' && snapshot.value.title)
          titles.set(snapshot.sessionId, snapshot.value.title.title);
    }
    // A checkpoint can lag the live log (e.g. right after a rename); the
    // connected Session's projection supersedes the cached value.
    const current = this.session;
    const liveTitle = current ? this.ctx.get('sessionTitle')?.get(current)?.title : undefined;
    if (current && liveTitle) titles.set(current.id, liveTitle);

    // Count user messages per session from the event log.
    const messageCounts = new Map<string, number>();
    await mapWithConcurrency(records, SESSION_LIST_READ_CONCURRENCY, async (record) => {
      const cached = this.messageCounts.get(record.header.id);
      if (cached !== undefined) {
        messageCounts.set(record.header.id, cached);
        return;
      }
      try {
        const snapshot = await query.readSession(record.header.id);
        const count = snapshot.events.filter(
          (event) => event.type === 'user/message' && event.data?.source?.kind === 'user',
        ).length;
        this.messageCounts.set(record.header.id, count);
        messageCounts.set(record.header.id, count);
      } catch {
        messageCounts.set(record.header.id, 0);
      }
    });

    return records.map((record): SessionSummary => ({
      id: record.header.id,
      title: titles.get(record.header.id) ?? record.header.id,
      directory: record.header.cwd,
      archived: workspace?.archivedSessionIds.includes(record.header.id) ?? false,
      pinned: workspace?.pinnedSessionIds.includes(record.header.id) ?? false,
      modified: record.header.createdAt,
      messageCount: messageCounts.get(record.header.id) ?? 0,
    }));
  }
  /** The effective directory recorded by a saved session, including later `/cd` changes. */
  async sessionDirectory(id: string) {
    const query = this.ctx.get('sessionQuery');
    if (!query) return undefined;
    const snapshot = await query.readSession(SessionId(id));
    let directory = snapshot.session.cwd;
    for (const event of snapshot.events)
      if (event.type === 'working-directory/change') directory = event.data.cwd;
    return directory;
  }
  async renameSession(id: string, title: string) {
    const titles = this.ctx.get('sessionTitle');
    if (!titles) throw new Error('Session titles are unavailable.');
    if (id === this.session?.id) return titles.rename(this.agent.session, title).title;
    const saved = await this.ctx.get('sessionPersistence')?.stat(SessionId(id));
    if (!saved || saved.header.origin === 'subagent')
      throw new Error('Choose a saved root session.');
    const current = this.agent.model.current()!;
    const handle = await this.ctx.agents.resume({
      resumeSessionId: SessionId(id),
      agentOptions: current,
    });
    try {
      return titles.rename(handle.agent.session, title).title;
    } finally {
      await handle.dispose();
    }
  }
  async manageSession(id: string, action: 'archive' | 'restore' | 'pin' | 'unpin') {
    const workspace = this.ctx.get('workspaceRegistry');
    if (!workspace) throw new Error('Session management is unavailable.');
    const sessionId = SessionId(id);
    if (action === 'archive') await workspace.archiveSession(sessionId);
    else if (action === 'restore') await workspace.unarchiveSession(sessionId);
    else if (action === 'pin') await workspace.pinSession(sessionId);
    else await workspace.unpinSession(sessionId);
  }
  forkPoints(): ForkPoint[] {
    const events = this.agent.session.snapshotEvents();
    return events
      .filter((event) => event.type === 'turn/end')
      .map((event): ForkPoint => {
        const prompt = events.findLast(
          (item) =>
            item.seq < event.seq &&
            item.type === 'user/message' &&
            item.data.source?.kind === 'user',
        );
        const text =
          prompt?.type === 'user/message'
            ? prompt.data.content
                .filter((part) => part.type === 'text')
                .map((part) => part.text)
                .join(' ')
            : '';
        return { value: String(event.seq), label: `Turn ${event.data.turn}`, description: text };
      });
  }
  async forkSession(boundary: number) {
    if (this.agent.status === 'running') throw new Error('Stop the response before forking.');
    if (!this.forkPoints().some((point) => point.value === String(boundary)))
      throw new Error('Choose a completed turn.');
    const seed = buildForkSeed(this.agent.session.snapshotEvents(), SessionSeq(boundary));
    const current = this.agent.model.current()!;
    const child = await this.ctx.agents.create({
      sessionId: SessionId('session-' + randomUUID().replaceAll('-', '')),
      seed,
      inheritedEventCount: SessionLogOffset(boundary + 1),
      meta: { cwd: await this.cd(), isSeeded: true },
      agentOptions: current,
    });
    try {
      await this.close();
    } catch (error) {
      await child.dispose();
      throw error;
    }
    this.handle = child;
    return child.agent.session.id;
  }

  /**
   * Fork the session at a boundary and switch to the forked session,
   * handling cwd mismatch by offering to change to the forked session's cwd.
   */
  async switchToForkedSession(
    boundary: number,
  ): Promise<{ sessionId: string; cwdChanged: boolean; newCwd?: string }> {
    if (this.agent.status === 'running') throw new Error('Stop the response before forking.');
    if (!this.forkPoints().some((point) => point.value === String(boundary))) {
      throw new Error('Choose a completed turn.');
    }
    const currentCwd = await this.cd();
    const seed = buildForkSeed(this.agent.session.snapshotEvents(), SessionSeq(boundary));
    const current = this.agent.model.current()!;
    const child = await this.ctx.agents.create({
      sessionId: SessionId('session-' + randomUUID().replaceAll('-', '')),
      seed,
      inheritedEventCount: SessionLogOffset(boundary + 1),
      meta: { cwd: currentCwd, isSeeded: true },
      agentOptions: current,
    });
    try {
      await this.close();
    } catch (error) {
      await child.dispose();
      throw error;
    }
    this.handle = child;
    const childCwd = await this.cd();
    let cwdChanged = false;
    if (childCwd !== currentCwd) {
      cwdChanged = true;
      // The child session already has its own cwd from the fork
      // We just return info about the change
    }
    return {
      sessionId: child.agent.session.id,
      cwdChanged,
      newCwd: cwdChanged ? childCwd : undefined,
    };
  }

  async jobs(): Promise<JobInfo[]> {
    const registry = this.ctx.get('jobs');
    if (!registry) throw new Error('Background jobs are unavailable.');
    const descendants = await this.ctx.get('subagents')?.listDescendants(this.agent.session.id);
    const owners = [
      this.agent.session.id,
      ...(descendants ?? []).filter((child) => child.kind === 'child').map((child) => child.id),
    ];
    return [
      ...new Map(
        owners.flatMap((owner) => registry.list(owner)).map((job) => [job.id, job]),
      ).values(),
    ].map((job): JobInfo => ({
      id: job.id,
      label: job.label,
      status: job.status,
      owner: job.owner ?? '',
      progress: job.progress,
    }));
  }
  /**
   * Discover this session's subagent children (recursive catalog walk).
   * Diagnostics rows are dropped — they describe unreadable branches, not
   * sessions — and the walk never loads Agents, so it stays cheap enough
   * to call at a turn boundary.
   */
  async subagents(): Promise<SubagentInfo[]> {
    const descendants =
      (await this.ctx.get('subagents')?.listDescendants(this.agent.session.id)) ?? [];
    return descendants.flatMap((entry): SubagentInfo[] => {
      if (entry.kind !== 'child') return [];
      return [
        {
          id: entry.id,
          label: entry.label ?? entry.id,
          ...(entry.path === undefined ? {} : { path: entry.path }),
          depth: entry.depth,
          activity: entry.activity,
          hasChildren: entry.hasChildren,
        },
      ];
    });
  }
  async job(id: string, stop = false): Promise<JobOutput | string | undefined> {
    const job = (await this.jobs()).find((job) => job.id === id);
    if (!job) throw new Error('Job not found in this session.');
    const registry = this.ctx.get('jobs')!;
    const owner = job.owner ? SessionId(job.owner) : this.agent.session.id;
    if (stop) return registry.kill(JobId(id), owner, 'Stopped from dspi');
    const output = registry.readAt(JobId(id), 0, owner);
    const text = output.chunks.map((chunk) => chunk.text).join('');
    return {
      text: `${job.label} · ${job.status} · ${job.id}\n${output.lossy || text.length > MAX_JOB_OUTPUT_LENGTH ? '[Earlier output omitted]\n' : ''}${text.slice(-MAX_JOB_OUTPUT_LENGTH)}`,
      lossy: output.lossy,
      chunks: output.chunks as readonly unknown[],
    };
  }
  async references(query: string, signal: AbortSignal): Promise<AutocompleteItem[]> {
    const cwd = await this.cd();
    const [files, skills, children] = await Promise.all([
      query.startsWith('skill:') || query.startsWith('agent:')
        ? []
        : (this.ctx.get('fileReferences')?.list(this.agent, query, signal) ?? []),
      this.ctx.get('skills')?.list({ scope: this.agent, cwd, signal }) ?? [],
      this.ctx.get('subagents')?.listDescendants(this.agent.session.id, signal) ?? [],
    ]);
    const needle = query.replace(/^(skill|agent):/, '').toLowerCase();
    return [
      ...files.flatMap((file) => {
        const value = formatFileMention(file, false);
        return value
          ? [
              {
                value,
                label: '@' + file.path + (file.kind === 'directory' ? '/' : ''),
                description: file.kind,
              },
            ]
          : [];
      }),
      ...skills
        .filter(
          (skill) =>
            !query.startsWith('agent:') &&
            skill.invocation.userInvocable &&
            skill.name.toLowerCase().includes(needle),
        )
        .map((skill) => ({
          value: '/' + skill.name,
          label: '@skill:' + skill.name,
          description: skill.description,
        })),
      ...children
        .filter(
          (child) =>
            !query.startsWith('skill:') &&
            child.kind === 'child' &&
            (child.path ?? child.id).toLowerCase().includes(needle),
        )
        .map((child) => ({
          value: '@' + (child.path ?? child.id),
          label: '@' + (child.path ?? child.id),
          description: 'Subagent · ' + (child.kind === 'child' ? child.activity : ''),
        })),
    ];
  }
  async choices(
    kind: 'sessions' | 'directories' | 'mode' | 'permissions',
    value?: string,
  ): Promise<ChoiceSet> {
    const ctx = this.ctx;
    if (kind === 'sessions') {
      const records = await this.sessions();
      const current = this.session?.id;
      return {
        options: records
          .filter((record) => !record.archived && record.id !== current)
          .sort((a, b) => Number(b.pinned) - Number(a.pinned))
          .map((record) => ({
            value: record.id,
            label: (record.pinned ? '★ ' : '') + record.title,
            description: record.directory,
          })),
      };
    }
    const agent = this.agent;
    if (kind === 'directories') {
      const entries = await readdir(await this.cd(), { withFileTypes: true });
      return {
        options: [
          { value: '..', label: '..', description: 'Parent directory' },
          ...entries
            .filter((entry) => entry.isDirectory())
            .map((entry) => ({ value: entry.name, label: entry.name })),
        ],
      };
    }
    if (kind === 'mode') {
      const mode = ctx.get('planMode');
      if (!mode) throw new Error('Plan mode is unavailable.');
      if (value !== undefined) {
        if (value !== 'default' && value !== 'plan') throw new Error(`Unknown mode: ${value}.`);
        mode.set(agent, value === 'plan');
      }
      const state = mode.get(agent);
      return {
        current: (state.pending ?? state.active) ? 'plan' : 'default',
        options: [
          { value: 'default', label: 'Default', description: 'Normal coding mode' },
          { value: 'plan', label: 'Plan', description: 'Plan changes before implementation' },
        ],
      };
    }
    const presets = ctx.get('permissionPresets');
    if (!presets) throw new Error('Permission presets are unavailable.');
    if (value !== undefined) presets.set(agent.session, value);
    return {
      current: presets.current(agent.session),
      options: presets.catalog().options.map((option) => ({
        value: option.value,
        label: option.name,
        description: option.description,
      })),
    };
  }
  async cd(path?: string) {
    return path === undefined
      ? this.ctx.workingDirectory.ensure(this.agent)
      : this.ctx.workingDirectory.set(this.agent, path);
  }
  authProviders(): AuthProvider[] {
    const fromAuthorization = this.ctx.authorization
      .list()
      .filter((flow) => flow.key.startsWith('llm-pi-ai/'))
      .map((flow): AuthProvider => ({
        value: flow.key.slice('llm-pi-ai/'.length),
        label: flow.label,
        description: `${flow.key.slice('llm-pi-ai/'.length)} · ${flow.methods.map((method) => (method.id === 'oauth' ? 'OAuth' : 'API key')).join(' / ')}`,
      }));
    // Custom routes such as Kilo do not ship an authorization flow through
    // llm-pi-ai (they are hand-declared), so they are offered here directly,
    // mirroring the DeepSeek seam, so the TUI can sign in to them.
    const extras: AuthProvider[] = [
      {
        value: KILO_PROVIDER_ID,
        label: KILO_DISPLAY_NAME,
        description: `${KILO_PROVIDER_ID} · API key`,
      },
      {
        value: OFM_KILO_PROVIDER_ID,
        label: OFM_KILO_DISPLAY_NAME,
        description: `${OFM_KILO_PROVIDER_ID} · No credentials required`,
      },
      {
        value: OFM_OPENCODE_PROVIDER_ID,
        label: OFM_OPENCODE_DISPLAY_NAME,
        description: `${OFM_OPENCODE_PROVIDER_ID} · No credentials required`,
      },
    ];
    const known = new Set([...fromAuthorization.map((item) => item.value), 'deepseek-official']);
    return [
      { value: 'deepseek-official', label: 'DeepSeek', description: 'deepseek-official · API key' },
      ...extras.filter((item) => !known.has(item.value)),
      ...fromAuthorization.filter((item) => item.value !== KILO_PROVIDER_ID),
    ];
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
    const route = provider ?? this.handle?.agent.model.current()?.provider;
    if (route === undefined) return { kind: 'none', label: 'No route selected' };
    if (route === 'deepseek-official') {
      const ref = 'DEEPSEEK_API_KEY';
      const info = await this.ctx.credentials.describe(credentialRef(ref));
      return info.configured
        ? describeCredentialRef(ref, info)
        : { kind: 'none', label: 'Not logged in' };
    }
    const record = await this.ctx.credentials.describeRecord(credentialKey('llm-pi-ai', route));
    if (record.configured)
      return record.kind === 'grant'
        ? { kind: 'oauth', label: 'OAuth login (saved)' }
        : { kind: 'store', label: 'Saved credential' };
    // Prefer the route's declared ambient sources: this is a cheap answer and
    // avoids provider-specific credential resolution on every send.
    const native = this.ctx.llm
      .listConfigurableProviders()
      .find((item) => item.provider === route)?.nativeAuth;
    if (native) {
      for (const ref of native.env) {
        const info = await this.ctx.credentials.describe(credentialRef(ref));
        if (info.configured) return describeCredentialRef(ref, info);
      }
      // No ambient env source is declared at all: an OAuth-only route has no
      // stored login here, while a keyless route needs no credential.
      if (native.env.length === 0)
        return native.oauth
          ? { kind: 'none', label: 'Not logged in' }
          : { kind: 'keyless', label: 'No credentials required' };
    }
    if (route === OFM_KILO_PROVIDER_ID) {
      const ref = credentialRef(OFM_KILO_API_KEY_ENV);
      const info = await this.ctx.credentials.describe(ref);
      if (!info.configured) await this.ctx.credentials.set(ref, 'public');
      return { kind: 'keyless', label: 'No credentials required' };
    }
    if (route === OFM_OPENCODE_PROVIDER_ID) {
      return { kind: 'keyless', label: 'No credentials required' };
    }
    if (route === KILO_PROVIDER_ID) {
      // Kilo is a hand-declared route: honour its declared env reference even
      // though it has no installed catalog entry or nativeAuth metadata.
      const info = await this.ctx.credentials.describe(credentialRef(KILO_API_KEY_ENV));
      if (info.configured) return describeCredentialRef(KILO_API_KEY_ENV, info);
      return { kind: 'none', label: 'Not logged in' };
    }
    const installed = builtinProviders().find((item) => item.id === route);
    if (!installed) return { kind: 'unknown', label: 'Provider-managed credentials' };
    const apiKey = installed.auth.apiKey;
    if (!apiKey)
      return installed.auth.oauth === undefined
        ? { kind: 'keyless', label: 'No credentials required' }
        : { kind: 'none', label: 'Not logged in' };
    const input = {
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
    try {
      const result = await (apiKey.check ? apiKey.check(input) : apiKey.resolve(input));
      if (!result) return { kind: 'none', label: 'Not logged in' };
      const source = typeof result.source === 'string' && result.source ? result.source : undefined;
      if (source) {
        const ref = native?.env.find((name) => source === name || source.includes(name));
        if (ref) return { kind: 'environment', ref, label: `${ref} (environment)` };
        return { kind: 'ambient', label: source };
      }
      return { kind: 'ambient', label: 'Provider credentials' };
    } catch {
      // Detection failure alone must not claim the route is logged out.
      return { kind: 'unknown', label: 'Provider-managed credentials' };
    }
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
    const route = provider ?? this.handle?.agent.model.current()?.provider;
    if (route === undefined) return [];
    const active = await this.credentialSource(route);
    const sources: string[] =
      active.kind === 'ambient' && active.label !== '' ? [active.label] : [];
    const native = this.ctx.llm
      .listConfigurableProviders()
      .find((item) => item.provider === route)?.nativeAuth;
    if (native) {
      for (const ref of native.env) {
        const info = await this.ctx.credentials.describe(credentialRef(ref));
        if (!info.configured) continue;
        const label = describeCredentialRef(ref, info).label;
        // The active source usually names one of these refs; listing both
        // would read as two credentials where there is one.
        if (!sources.some((existing) => existing.startsWith(ref))) sources.push(label);
      }
    }
    return sources;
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
    const ctx = this.ctx;
    const provider = options?.provider ?? this.agent.model.current()!.provider;
    if (!options?.reauthenticate) {
      const source = await this.credentialSource(provider, signal);
      if (source.kind === 'keyless') return `${provider} does not require credentials.`;
      if (source.kind !== 'none' && source.kind !== 'unknown')
        return `Already logged in to ${provider}.`;
    }
    const onAuth = options?.onAuth ?? this.callbacks.onAuth;
    // The name the login surface titles its prompts with, so a step the seam
    // words generically ("Enter your API key") still reads as this provider's.
    const routeFlow = ctx.authorization
      .list()
      .find((entry) => entry.key === `llm-pi-ai/${provider}`);
    const providerLabel =
      provider === 'deepseek-official'
        ? 'DeepSeek'
        : provider === KILO_PROVIDER_ID
          ? KILO_DISPLAY_NAME
          : (routeFlow?.label ?? provider);
    const selections: string[] = [];
    let cursor = 0;
    // A declined step inside the auth seam settles the whole attempt as
    // cancelled, so going back one level means starting the attempt over from
    // the method select. `selections` bounds that: once the stack is empty the
    // human declined the login itself, and the flow ends instead of looping.
    let goingBack = false;
    const prompt = async (params: Record<string, unknown>, promptSignal = signal) => {
      const message =
        typeof params.message === 'string' ? params.message.replace(/:\s*$/, '') : 'Login';
      const codexMethod =
        params.kind === 'select' && message === 'Select OpenAI Codex login method';
      const display = codexMethod
        ? {
            ...params,
            providerLabel,
            message: 'How would you like to log in to Codex?',
            options: (params.options as { id: string; label: string }[]).map((item) => ({
              ...item,
              label:
                item.id === 'browser'
                  ? 'Open a browser'
                  : item.id === 'device_code'
                    ? 'Use a device code'
                    : item.label,
              description:
                item.id === 'browser'
                  ? 'Log in on this computer'
                  : item.id === 'device_code'
                    ? 'Log in from another device'
                    : undefined,
            })),
          }
        : { ...params, message, providerLabel };
      if (params.kind === 'select' && cursor < selections.length) return selections[cursor++];
      const answer = await onAuth?.('dspi/auth-prompt', display, promptSignal);
      promptSignal?.throwIfAborted();
      if (typeof answer !== 'string' || !answer.trim()) {
        // Nothing to unwind means the human declined the login itself; one
        // question past the method select is a step back, not an exit. The UI
        // surfaces "Cancelled." when the decline reaches the caller.
        if (selections.length > 0) {
          selections.pop();
          goingBack = true;
        }
        throw new AuthorizationDeclinedError();
      }
      if (params.kind === 'select') {
        selections.push(answer);
        cursor++;
      }
      return answer;
    };
    while (true) {
      cursor = 0;
      goingBack = false;
      try {
        if (provider === 'deepseek-official') {
          await ctx.credentials.set(
            credentialRef('DEEPSEEK_API_KEY'),
            (await prompt({ kind: 'secret', message: 'DeepSeek API key' })).trim(),
          );
        } else if (provider === OFM_KILO_PROVIDER_ID) {
          await this.ctx.credentials.set(credentialRef(OFM_KILO_API_KEY_ENV), 'public');
        } else if (provider === OFM_OPENCODE_PROVIDER_ID) {
          await this.ctx.credentials.set(credentialRef('OFM_OPENCODE_SDK_API_KEY'), 'public');
        } else if (provider === KILO_PROVIDER_ID) {
          await ctx.credentials.set(
            credentialRef(KILO_API_KEY_ENV),
            (await prompt({ kind: 'secret', message: 'Kilo API key' })).trim(),
          );
        } else {
          const flow = ctx.authorization
            .list()
            .find((entry) => entry.key === `llm-pi-ai/${provider}`);
          if (!flow)
            throw new Error(`No login method for ${provider}. Configure credentials and retry.`);
          const method =
            flow.methods.length > 1
              ? await prompt({
                  kind: 'select',
                  message: `How would you like to log in to ${flow.label}?`,
                  options: flow.methods.map((method) => ({
                    ...method,
                    label:
                      method.id === 'oauth'
                        ? 'Log in with your account'
                        : method.id === 'api-key'
                          ? 'Use an API key'
                          : method.label,
                    description: method.label,
                  })),
                })
              : (flow.methods.find((method) => method.id === 'oauth')?.id ?? flow.methods[0]?.id);
          const result = await ctx.authorization.begin({
            key: flow.key,
            method,
            signal,
            interaction: {
              notify: (notice) => {
                void onAuth?.('dspi/auth-notice', { ...notice }).catch((err: unknown) => {
                  console.error('Failed to send auth notice:', err);
                });
              },
              prompt: (question) =>
                prompt(
                  {
                    kind: question.kind,
                    message: question.message,
                    ...(question.kind === 'select' ? { options: question.options } : {}),
                  },
                  question.signal && signal
                    ? AbortSignal.any([question.signal, signal])
                    : (question.signal ?? signal),
                ),
            },
          });
          signal?.throwIfAborted();
          if (result.status !== 'authorized')
            throw new AuthorizationDeclinedError('Login cancelled');
        }
        break;
      } catch (error) {
        // A decline that unwound a selection is a step back: ask the
        // method select again and start the seam attempt over. A decline
        // at the top select, or an attempt the caller already withdrew,
        // leaves the login and surfaces as "Cancelled." in the UI.
        if (!goingBack || signal?.aborted) throw error;
      }
    }
    this.authFailed = false;
    return undefined;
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
    if (provider === 'deepseek-official')
      await this.ctx.credentials.unset(credentialRef('DEEPSEEK_API_KEY'));
    else if (provider === KILO_PROVIDER_ID) {
      await this.ctx.credentials.unset(credentialRef(KILO_API_KEY_ENV));
    } else if (provider === OFM_OPENCODE_PROVIDER_ID) {
      await this.ctx.credentials.unset(credentialRef('OFM_OPENCODE_SDK_API_KEY'));
    } else {
      const key = credentialKey('llm-pi-ai', provider);
      if (!this.ctx.authorization.list().some((flow) => flow.key === key))
        throw new Error(`Unknown provider: ${provider}.`);
      this.ctx.authorization.cancel(key);
      await this.ctx.credentials.deleteRecord(key);
    }
    const refs =
      provider === 'deepseek-official'
        ? ['DEEPSEEK_API_KEY']
        : provider === KILO_PROVIDER_ID
          ? [KILO_API_KEY_ENV]
          : provider === OFM_OPENCODE_PROVIDER_ID
            ? ['OFM_OPENCODE_SDK_API_KEY']
            : (this.ctx.llm.listConfigurableProviders().find((item) => item.provider === provider)
                ?.nativeAuth?.env ?? []);
    const remaining: string[] = [];
    for (const ref of refs)
      if ((await this.ctx.credentials.describe(credentialRef(ref))).configured) remaining.push(ref);
    return remaining;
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
    const activity = this.trackActivity(new AbortController());
    const combinedSignal = signal ? AbortSignal.any([signal, activity.signal]) : activity.signal;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        let firstToken: number | undefined;
        let failure: { code: string; status?: number; message: string } | undefined;
        let finished = false;
        for await (const chunk of this.ctx.llm.stream({
          provider,
          model,
          sessionId: this.agent?.session?.id ?? 'test',
          messages: [{ role: 'user', content: [{ type: 'text', text: 'Reply with OK.' }] }],
          maxTokens: 1,
          signal: AbortSignal.any([combinedSignal, AbortSignal.timeout(30_000)]),
        })) {
          if ((chunk.type === 'text-delta' || chunk.type === 'reasoning-delta') && chunk.text)
            firstToken ??= performance.now();
          if (chunk.type === 'finish') {
            finished = true;
            if (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted')
              failure = chunk.reason.failure;
          }
        }
        if (failure) {
          if (isAuthFailure(failure)) {
            if (attempt === 0) {
              await this.authenticate(combinedSignal, { provider, reauthenticate: true });
              continue;
            }
          }
          return { ok: false, error: `[${failure.code}] ${failure.message}` };
        }
        if (!finished) return { ok: false, error: 'Model connection check did not finish.' };
        return { ok: true };
      }
      return { ok: false, error: 'Max retries exceeded' };
    } finally {
      this.activities.delete(activity);
      if (this.activity === activity) this.activity = undefined;
    }
  }
  private async checkConnection() {
    const agent = this.agent;
    const current = agent.model.current()!;
    const activity = this.trackActivity(new AbortController());
    const signal = this.options.signal
      ? AbortSignal.any([this.options.signal, activity.signal])
      : activity.signal;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        let firstToken: number | undefined;
        let latest: TokenUsage | undefined;
        let failure: { code: string; status?: number; message: string } | undefined;
        let finished = false;
        let finishedAt: number | undefined;
        for await (const chunk of this.ctx.llm.stream({
          provider: current.provider,
          model: current.model,
          sessionId: agent.session.id,
          messages: [{ role: 'user', content: [{ type: 'text', text: 'Reply with OK.' }] }],
          maxTokens: 1,
          signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
        })) {
          if ((chunk.type === 'text-delta' || chunk.type === 'reasoning-delta') && chunk.text)
            firstToken ??= performance.now();
          if (chunk.type === 'usage') latest = chunk.usage;
          if (chunk.type === 'finish') {
            finished = true;
            finishedAt = performance.now();
            if (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted')
              failure = chunk.reason.failure;
          }
        }
        if (failure) {
          if (isAuthFailure(failure)) {
            this.authFailed = true;
            if (attempt === 0) {
              await this.authenticate(signal, {
                provider: current.provider,
                reauthenticate: true,
              });
              continue;
            }
          }
          throw new Error(`[${failure.code}] ${failure.message}`);
        }
        if (!finished) throw new Error('Model connection check did not finish.');
        const info = await this.ctx.llm.resolveModelInfo(current.provider, current.model, signal);
        const generationMs =
          firstToken === undefined || finishedAt === undefined
            ? undefined
            : finishedAt - firstToken;
        this.connection = {
          contextWindow: info.context?.contextWindow,
          latest,
          generationMs,
          outputTokensPerSecond:
            latest && generationMs ? (latest.outputTokens * 1000) / generationMs : undefined,
        };
        this.authFailed = false;
        return;
      }
    } finally {
      this.activities.delete(activity);
      if (this.activity === activity) this.activity = undefined;
    }
  }
  async stats(connect = false, onSnapshot?: (stats: SessionStats) => void): Promise<SessionStats> {
    // A connection check sends a real (1-token) request. Running one while a
    // turn is streaming doubles the request rate against the same account, so
    // the probe is skipped for a busy agent and only local facts are reported.
    if (connect && this.agent.status === 'running') connect = false;
    if (connect) {
      if (onSnapshot && !this.authFailed) onSnapshot(await this.stats());
      await this.checkConnection();
    }
    if (this.authFailed) throw new Error('Login failed. Run /login.');
    const current = this.agent.model.current()!;
    const info = await this.ctx.llm.resolveModelInfo(current.provider, current.model);
    if (connect)
      this.limits = await readLimits(
        this.ctx.credentials,
        current.provider,
        this.options.signal,
        async (provider, record) => {
          const catalog = builtinProviders().find((item) => item.id === provider);
          const auth = await catalog?.auth.apiKey?.resolve({
            ctx: {
              env: async (name) => (await this.ctx.credentials.resolve(credentialRef(name)))?.value,
              fileExists: async () => false,
            },
            credential:
              record?.kind === 'api-key'
                ? { type: 'api_key', key: record.key, env: record.env }
                : undefined,
            signal: this.options.signal ?? new AbortController().signal,
          });
          return auth?.auth.apiKey;
        },
      );
    const mode = this.ctx.get('planMode')?.get(this.agent);
    const permissions = this.ctx.get('permissionPresets');
    const preset = permissions?.current(this.agent.session);
    const policy = preset && preset !== 'custom' ? permissions?.resolve(preset) : undefined;
    const values = this.ctx.sessionProjections.snapshot(this.agent.session, [
      'tokenUsage',
      'contextPressure',
    ]).values;
    const conversation = latestRequestStats(this.agent.session.snapshotEvents());
    const probe = !conversation.latest && this.connection;
    return {
      model: {
        provider: current.provider,
        name: current.model,
        effort:
          current.reasoningEffort ??
          info.reasoning?.defaultEffort ??
          (info.reasoning?.efforts.length ? 'Provider default' : undefined),
        maxOutput: this.agent.options.maxTokens ?? info.defaultMaxTokens,
      },
      session: { id: this.agent.session.id, directory: await this.cd() },
      settings: {
        mode: mode ? ((mode.pending ?? mode.active) ? 'Plan' : 'Default') : undefined,
        permission: preset,
        sandbox: policy?.sandbox,
        approval: policy?.approval,
      },
      limits: this.limits,
      totals: values.tokenUsage ?? {
        uncachedInputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 0,
      },
      context: {
        ...values.contextPressure,
        ...(values.contextPressure?.contextWindow === undefined && info.context?.contextWindow
          ? { contextWindow: info.context?.contextWindow }
          : {}),
      },
      ...conversation,
      ...(probe
        ? {
            latest: probe.latest,
            generationMs: probe.generationMs,
            outputTokensPerSecond: probe.outputTokensPerSecond,
            latestSource: 'connection check' as const,
          }
        : {}),
    };
  }
  async commands(): Promise<CommandDescriptor[]> {
    return [...this.ctx.commands.list(this.agent)];
  }
  async attach(path: string): Promise<AdmittedPromptContentPart> {
    path = resolve(await this.cd(), path);
    const info = await stat(path);
    if (!info.isFile() || info.size > MAX_FILE_SIZE)
      throw new Error('Choose a regular file up to 20 MiB.');
    const data = (await readFile(path)).toString('base64');
    const mediaTypes: Record<string, ImageMediaType> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
    };
    const mime = mediaTypes[path.split('.').at(-1)?.toLowerCase() ?? ''];
    if (mime)
      return (
        await this.ctx.attachments.admitPromptContent([
          { type: 'image', data, mediaType: mime, name: basename(path) },
        ])
      )[0];
    return {
      type: 'file',
      attachment: await this.ctx.attachments.admitEncodedFile({ data, name: basename(path) }),
    };
  }
  async run(
    text: string,
    onEvent?: (event: RuntimeEvent) => void,
    attachments: AdmittedPromptContentPart[] = [],
    options: RunOptions = {},
  ): Promise<RunResult> {
    const ctx = this.ctx;
    const agent = this.agent;
    const events: SessionEvent[] = [];
    let failure: unknown;
    let retriedAuth = false;
    const commandInput = options.commands !== false && text.trimStart().startsWith('/');
    const concurrent = agent.status === 'running' && commandInput;
    const activity = new AbortController();
    if (!concurrent) this.activity = activity;
    const signal = this.options.signal
      ? AbortSignal.any([activity.signal, this.options.signal])
      : activity.signal;
    const disposers = concurrent
      ? []
      : [
          ctx.on('session/event', (session: Session, event: SessionEvent) => {
            const subject = ctx.agents.get(session.id);
            if (session !== agent.session && (!subject || !this.owns(subject))) return;
            if (session === agent.session) events.push(event);
            onEvent?.({ method: 'session.event', params: { sessionId: session.id, event } });

            // DSH logs two tool events per call: `tool/call` (the model's raw
            // arguments string) and `tool/result` (model-facing content, failure
            // state, and the tool-private `meta` its presenter reads back). The
            // UI turns them into one card: pending on the call, settled on the
            // result. A replayed log drives the same handlers.
            if (event.type === 'tool/call') {
              const callId = String(event.data.callId);
              const rawArgs = event.data.arguments;
              const isFirstCall = !this.toolCallArgs.has(callId);
              this.toolCallArgs.set(callId, rawArgs);
              if (isFirstCall) {
                this.emitToolEvent('tool_execution_start', {
                  toolName: event.data.name,
                  toolCallId: callId,
                  args: parseArguments(rawArgs),
                });
              } else {
                // Streaming arguments update
                this.emitToolEvent('tool_execution_update', {
                  toolCallId: callId,
                  partialResult: { args: parseArguments(rawArgs) },
                });
              }
            } else if (event.type === 'tool/result') {
              const callId = String(event.data.message.toolCallId);
              this.toolCallArgs.delete(callId);
              this.emitToolEvent('tool_execution_end', {
                toolCallId: callId,
                result: {
                  content: event.data.message.content,
                  isError: event.data.message.isError === true,
                  ...(event.data.meta === undefined ? {} : { meta: event.data.meta }),
                },
                isError: event.data.message.isError === true,
              });
            }
          }),
          ctx.on('agent/error', (event) => {
            if (event.agent === agent) failure = event.error;
          }),
          ctx.on('agent/assistant-stream', ({ agent: subject, frame }) => {
            if (!this.owns(subject) || frame.type !== 'chunk') return;
            const params = { sessionId: subject.session.id, attemptId: frame.attemptId };
            // The model's own reasoning streams as its own deltas, exactly like
            // the answer text, so the UI can render it live (pi-style).
            if (frame.chunk.type === 'reasoning-delta')
              onEvent?.({
                method: 'assistant.reasoning',
                params: { ...params, text: frame.chunk.text, index: frame.chunk.index },
              });
            else if (frame.chunk.type === 'text-delta')
              onEvent?.({
                method: 'assistant.delta',
                params: { ...params, text: frame.chunk.text, index: frame.chunk.index },
              });
          }),
          ctx.on('agent/request-error', async (request, next) => {
            if (request.agent !== agent || retriedAuth || !isAuthFailure(request.failure))
              return next();
            this.authFailed = true;
            if (options.authenticate === false)
              throw new Error(
                `Login required. Run dspi login ${agent.model.current()!.provider} in a terminal first.`,
              );
            retriedAuth = true;
            await this.authenticate(request.signal, {
              provider: agent.model.current()!.provider,
              reauthenticate: true,
            });
            return { kind: 'retry' };
          }),
        ];
    try {
      let commandText: string | undefined;
      let commandError = false;
      const leading = commandInput ? /^\s*\/([^\s]+)/.exec(text)?.[1] : undefined;
      // Handle /skill:name invocation: extract skill name after "skill:" prefix
      const skillName = leading?.startsWith('skill:') ? leading.slice('skill:'.length) : leading;
      const isSkillInvocation = skillName !== undefined && skillName !== leading;
      const skill =
        skillName && leading && !resolveCommand(leading, ctx.commands.list(agent))
          ? (await ctx.get('skills')?.list({ scope: agent, cwd: await this.cd(), signal }))?.some(
              (s) => s.name === skillName && s.invocation.userInvocable,
            )
          : false;
      if (commandInput && !skill) {
        const submitted: CommandSubmitAttachment[] = [];
        for (const attachment of attachments) {
          if (attachment.type !== 'image')
            throw new Error('Attachments can only be sent with a message.');
          const image = await ctx.attachments.readImage(attachment.attachment, signal);
          submitted.push({
            type: 'image',
            data: Buffer.from(image.data).toString('base64'),
            mediaType: image.ref.mediaType,
            ...(image.ref.name ? { name: image.ref.name } : {}),
          });
        }
        const commands = ctx.commands.list(agent);
        const match = /^\s*\/([^\s]+)([\s\S]*)$/.exec(text)!;
        const command = resolveCommand(match[1], commands);
        if (!command) throw new Error(`Unknown dsh command: /${match[1]}.`);
        const execution = await ctx.commands.execute(
          agent,
          `/${command.name}${match[2]}`,
          submitted,
          signal,
        );
        if (!execution) throw new Error('Command unavailable.');
        commandText = execution.result.text;
        commandError = execution.result.kind === 'error';
      } else if (isSkillInvocation && skillName) {
        // Skill invocation: load and inject skill content
        const skillDef = await ctx
          .get('skills')
          ?.get(skillName, { scope: agent, cwd: await this.cd(), signal });
        if (skillDef) {
          agent.followup(
            createUserMessage({
              content: [{ type: 'text', text: skillDef.content }, ...attachments],
              source: { kind: 'user' },
            }),
          );
        } else {
          throw new Error(`Skill not found: ${skillName}`);
        }
      } else {
        const provider = agent.model.current()?.provider;
        if (provider !== undefined && !(await this.hasCredentials(provider, signal)))
          throw new Error(
            options.authenticate === false
              ? `Login required. Run dspi login ${provider} in a terminal first.`
              : `Not logged in to ${provider}. Run /login ${provider}.`,
          );
        agent.followup(
          createUserMessage({
            content: [{ type: 'text', text }, ...attachments],
            source: { kind: 'user' },
          }),
        );
      }
      if (!concurrent) await this.wait();
      if (failure) throw failure;
      const assistant = events.findLast((event) => event.type === 'assistant/message');
      const attempt = events.findLast((event) => event.type === 'assistant/attempt');
      const error = attempt && latestFailure(attempt);
      const end = events.findLast((event) => event.type === 'turn/end');
      const aborted = end?.type === 'turn/end' && end.data.reason.kind === 'aborted';
      if (assistant) this.authFailed = false;
      return {
        sessionId: agent.session.id,
        finalResponse:
          assistant?.type === 'assistant/message'
            ? contentText(assistant.data.message.content)
            : (commandText ?? error?.message ?? ''),
        finishReason: aborted
          ? 'aborted'
          : commandError || (error && (!assistant || attempt!.seq > assistant.seq))
            ? 'error'
            : 'completed',
        events,
      };
    } finally {
      disposers.forEach((dispose) => dispose());
      if (this.activity === activity) this.activity = undefined;
    }
  }
  private async wait() {
    const agent = this.agent;
    const subagents = this.ctx.get('subagents');
    while (true) {
      await agent.whenIdle();
      const seq = agent.session.seq;
      const children = await subagents?.waitForTreeWork(agent);
      if (!children && agent.status === 'idle' && agent.session.seq === seq) return;
    }
  }
  async cancel() {
    this.abortActivities();
    this.activity?.abort();
    this.agent.cancel({ kind: 'user' });
    await this.wait();
  }
  async close() {
    if (this.closing) return this.closing;
    const handle = this.handle;
    if (!handle) return;
    // Drop the OpenCode free-lane session id for the conversation we are
    // leaving so the Map does not grow unbounded across session switches.
    // Clear the whole map since a Runtime instance manages at most one session
    // at a time; stale entries from previous sessions are dropped here.
    try {
      this.ofmOpencodeSessionIds.clear();
    } catch {
      // Best-effort: a half-initialized handle must not block close.
    }
    // A closing runtime must not arm or queue another continuation round, and
    // every granted hook — built-in or plugin — is revoked with it.
    if (this.handle !== undefined) {
      this.loopMode.stop(this.handle.agent);
      this.vibeMode.stop(this.handle.agent);
    }
    this.hooks.dispose();
    this.abortActivities();
    this.activity?.abort();
    this.closing = handle.dispose();
    try {
      await this.closing;
    } finally {
      if (this.handle === handle) this.handle = undefined;
      this.closing = undefined;
    }
  }
}
/** The model emits tool arguments as a raw JSON string; a partial or malformed
 * stream has no usable arguments yet, so fall back to an empty object. */
function parseArguments(raw: unknown): Record<string, unknown> {
  if (typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function latestFailure(event: SessionEvent) {
  if (event.type !== 'assistant/attempt') return;
  const finish = event.data.stream.findLast(
    (record) => record.type === 'chunk' && record.chunk.type === 'finish',
  );
  if (
    finish?.type === 'chunk' &&
    finish.chunk.type === 'finish' &&
    finish.chunk.reason.kind === 'error'
  )
    return finish.chunk.reason.failure;
}

/** How many session logs may be read at once while listing sessions. */
const SESSION_LIST_READ_CONCURRENCY = 8;

/**
 * Run `task` over `items` with at most `limit` in flight.
 *
 * `Promise.all` over every saved session opened every log at once; a bounded
 * pool keeps the same result with a predictable I/O footprint. A failing item
 * is recorded and the rest still run to completion — rejecting on the first
 * failure would abandon the queue and leave the remaining sessions without a
 * count. The collected failures are thrown as one AggregateError afterwards,
 * so a caller that handles per-item errors itself never sees a rejection.
 */
export async function mapWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<void>,
): Promise<void> {
  const failures: unknown[] = [];
  const run = async (item: T): Promise<void> => {
    try {
      await task(item);
    } catch (error) {
      failures.push(error);
    }
  };
  if (items.length <= limit) {
    for (const item of items) await run(item);
  } else {
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < items.length) await run(items[cursor++]!);
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  }
  if (failures.length > 0)
    throw new AggregateError(
      failures,
      `mapWithConcurrency: ${failures.length} of ${items.length} items failed`,
    );
}
