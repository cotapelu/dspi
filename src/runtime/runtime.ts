import type { Context } from '@deepseek-ai/cordis';
import type {
  Agent,
  AgentHandle,
  AssistantStreamFrame,
  ModelSelection,
} from '@deepseek-ai/dsh-agent';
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
import {
  credentialRef,
  credentialKey,
  type CredentialInfo,
  type CredentialRecord,
} from '@deepseek-ai/dsh-credentials';
import { AuthorizationDeclinedError } from '@deepseek-ai/dsh-authorization';
import { UserQuestionError } from '@deepseek-ai/dsh-user-questions';

import type { AdmittedPromptContentPart, ImageMediaType } from '@deepseek-ai/dsh-attachment';
import type { SubagentDescendantListEntry } from '@deepseek-ai/dsh-subagent';
import type { SessionLogSnapshot } from '@deepseek-ai/dsh-session-query';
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

/**
 * Custom routes such as Kilo do not ship an authorization flow through
 * llm-pi-ai (they are hand-declared), so they are offered directly here,
 * mirroring the DeepSeek seam, so the TUI can sign in to them.
 */
const CUSTOM_AUTH_PROVIDERS: readonly AuthProvider[] = [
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

/** The request URL a fetch input names, in any of its three shapes. */
function fetchInputUrl(input: Parameters<typeof fetch>[0]): string | undefined {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  if (input !== null && typeof input === 'object' && 'url' in input) {
    const urlValue = (input as { url?: unknown }).url;
    if (typeof urlValue === 'string') return urlValue;
  }
  return undefined;
}

function wrapFetchForLanes(): void {
  if (fetchLanesWrapped) return;
  fetchLanesWrapped = true;
  const prior = globalThis.fetch.bind(globalThis);
  const wrapper = (async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> => {
    const url = fetchInputUrl(input);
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
  CommandId,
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
    this.installApprovalHandler(ctx);
    this.installGatewayHeaderHandler(ctx);
    this.installUserQuestionHandler(ctx, options);
  }

  /** Tool approvals: session grants short-circuit, otherwise the TUI decides. */
  private installApprovalHandler(ctx: Context): void {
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
  }

  /** Outbound request headers: strip Kilo's, inject the OpenCode free-lane set. */
  private installGatewayHeaderHandler(ctx: Context): void {
    ctx.on('llm-pi-ai/request-headers', (request, headers, next) => {
      const result = next();
      if (request.provider === OFM_KILO_PROVIDER_ID) result.delete('authorization');
      if (request.provider === OFM_OPENCODE_PROVIDER_ID) {
        // Mint (and reuse) a stable OpenCode session id per DSH conversation,
        // then emit the four matching session headers the free gate checks. The
        // static UA/client/project/authorization come from the route profile.
        this.applyOpencodeGatewayHeaders(request, result);
      }
      return result;
    });
  }

  /** User questions: the TUI's prompt, with cancellation as a typed error. */
  private installUserQuestionHandler(ctx: Context, options: RuntimeOptions): void {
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

  /**
   * Mint (and reuse) a stable OpenCode session id per DSH conversation, then
   * emit the four matching session headers the free gate checks. The static
   * UA/client/project/authorization come from the route profile.
   */
  applyOpencodeGatewayHeaders(
    request: { sessionId?: string },
    result: { set(key: string, value: string): void },
  ): void {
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
    return this.compaction.compactNow(
      this.compactAgentContext(signal),
      signal,
      sourceCommandId as CommandId | undefined,
    );
  }

  /**
   * The context a manual compaction runs in: the live session, the active
   * route, and a maintenance runner that borrows the activity tracker so a
   * compaction cannot fire while the agent is busy.
   */
  private compactAgentContext(signal: AbortSignal): ManualCompactAgentContext {
    const model = this.agent.model.current();
    return {
      session: this.agent.session,
      options: { provider: model?.provider, model: model?.model },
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
    return this.schedule.create(request, actorSessionId as SessionId | undefined, signal);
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
    return this.schedule.edit(request, actorSessionId as SessionId | undefined, signal);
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
    this.connection = undefined;
    this.limits = undefined;
    const agentOptions = await this.buildAgentOptions(route);
    // Re-opening the session already attached is a model switch, not a resume:
    // select on the live agent and skip the session machinery entirely.
    if (callbacks.resume !== undefined && this.session?.id === callbacks.resume) {
      this.selectModel(this.agent, route);
      this.callbacks = callbacks;
      this.authFailed = false;
      return this.agent.session.id;
    }
    if (callbacks.resume) await this.assertResumeAllowed(callbacks.resume);
    await this.close();
    this.callbacks = callbacks;
    this.authFailed = false;
    this.handle = await this.openHandle(route, callbacks.resume, agentOptions);
    return this.agent.session.id;
  }

  /** The route options for a connection: provider/model plus the reasoning effort when set. */
  private async buildAgentOptions(route: Route) {
    const options = {
      ...route,
      ...(this.options.reasoningEffort ? { reasoningEffort: this.options.reasoningEffort } : {}),
    };
    await this.ctx.llm.resolveCallConfig(options);
    return options;
  }

  /** Refuse a resume that the workspace registry or the session header forbids. */
  private async assertResumeAllowed(resume: string): Promise<void> {
    const ctx = this.ctx;
    if (ctx.get('workspaceRegistry')?.archivedSessionIds.includes(SessionId(resume)))
      throw new Error('Session is archived. Run /restore.');
    const record = await ctx.get('sessionPersistence')?.stat(SessionId(resume));
    if (record?.header.origin === 'subagent')
      throw new Error('Resume the root session instead of a subagent.');
  }

  /** Resume the saved session, or create a fresh one from the route. */
  private async openHandle(route: Route, resume: string | undefined, agentOptions: object) {
    const ctx = this.ctx;
    return resume
      ? await ctx.agents.resume({
          resumeSessionId: SessionId(resume),
          agentOptions,
          setup: (_scope, agent) => this.selectModel(agent, route),
        })
      : await ctx.agents.create({
          sessionId: SessionId('session-' + randomUUID().replaceAll('-', '')),
          meta: { cwd: this.options.cwd },
          agentOptions,
        });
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
    const records = (await query.listSessions()).filter(
      (record) => record.persisted && record.header.origin !== 'subagent',
    );
    const titles = await this.sessionTitles(records);
    const messageCounts = await this.sessionMessageCounts(records, query);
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

  /**
   * Title per session: cached projection first, authoritative log for the
   * sessions the cache cannot answer, and the connected Session's projection
   * over both — a checkpoint can lag the live log (e.g. right after a rename).
   */
  private async sessionTitles(
    records: readonly { header: { id: SessionId } }[],
  ): Promise<Map<string, string>> {
    const query = this.ctx.get('sessionQuery')!;
    const scan = this.scanCachedTitles(records);
    for (const [id, title] of await this.readAuthoritativeTitles(query, scan.missing))
      scan.titles.set(id, title);
    // A checkpoint can lag the live log (e.g. right after a rename); the
    // connected Session's projection supersedes the cached value.
    const current = this.session;
    const liveTitle = current ? this.ctx.get('sessionTitle')?.get(current)?.title : undefined;
    if (current && liveTitle) scan.titles.set(current.id, liveTitle);
    return scan.titles;
  }

  /** Titles the projection cache can answer, plus the ids it cannot. */
  private scanCachedTitles(records: readonly { header: { id: SessionId } }[]): {
    titles: Map<string, string>;
    missing: SessionId[];
  } {
    const cache = this.ctx.get('sessionProjectionCache');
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
    return { titles, missing };
  }

  /** Titles for the sessions the cache could not answer, read from the log. */
  private async readAuthoritativeTitles(
    query: {
      readTitleSnapshots(
        ids: readonly SessionId[],
      ): Promise<
        readonly { status: string; sessionId: SessionId; value?: { title?: { title: string } } }[]
      >;
    },
    missing: readonly SessionId[],
  ): Promise<Map<string, string>> {
    const titles = new Map<string, string>();
    if (missing.length === 0) return titles;
    for (const snapshot of await query.readTitleSnapshots(missing))
      if (snapshot.status === 'fulfilled' && snapshot.value?.title)
        titles.set(snapshot.sessionId, snapshot.value.title.title);
    return titles;
  }

  /** User-message count per session, from the event log, memoized per Runtime. */
  private async sessionMessageCounts(
    records: readonly { header: { id: SessionId } }[],
    query: { readSession(id: SessionId): Promise<SessionLogSnapshot> },
  ): Promise<Map<string, number>> {
    const messageCounts = new Map<string, number>();
    await mapWithConcurrency(records, SESSION_LIST_READ_CONCURRENCY, async (record) => {
      const cached = this.messageCounts.get(record.header.id);
      if (cached !== undefined) {
        messageCounts.set(record.header.id, cached);
        return;
      }
      const count = await this.countUserMessages(record.header.id, query);
      this.messageCounts.set(record.header.id, count);
      messageCounts.set(record.header.id, count);
    });
    return messageCounts;
  }

  /** User messages in one session log; an unreadable log counts as empty. */
  private async countUserMessages(
    id: SessionId,
    query: { readSession(id: SessionId): Promise<SessionLogSnapshot> },
  ): Promise<number> {
    try {
      const snapshot = await query.readSession(id);
      return snapshot.events.filter(
        (event) => event.type === 'user/message' && event.data?.source?.kind === 'user',
      ).length;
    } catch {
      return 0;
    }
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
      .map((event) => ({
        value: String(event.seq),
        label: `Turn ${event.data.turn}`,
        description: turnPromptText(events, event.seq),
      }));
  }
  async forkSession(boundary: number) {
    this.assertForkable(boundary);
    const child = await this.createForkedAgent(boundary, await this.cd());
    await this.adoptForkedChild(child);
    return child.agent.session.id;
  }

  /** Close the old session and take the forked child's handle as the live one. */
  private async adoptForkedChild(child: { dispose(): Promise<void> }): Promise<void> {
    try {
      await this.close();
    } catch (error) {
      // A failed close must not leak the child we just created.
      await child.dispose();
      throw error;
    }
    this.handle = child as typeof this.handle;
  }

  /** A fork needs an idle agent and a completed turn to fork from. */
  private assertForkable(boundary: number): void {
    if (this.agent.status === 'running') throw new Error('Stop the response before forking.');
    if (!this.forkPoints().some((point) => point.value === String(boundary)))
      throw new Error('Choose a completed turn.');
  }

  /**
   * The seeded child agent for a fork boundary, shared by both fork paths:
   * a fresh session id, the seed built from the events below the boundary, and
   * the active model options inherited unchanged.
   */
  private async createForkedAgent(boundary: number, cwd: string) {
    const seed = buildForkSeed(this.agent.session.snapshotEvents(), SessionSeq(boundary));
    return this.ctx.agents.create({
      sessionId: SessionId('session-' + randomUUID().replaceAll('-', '')),
      seed,
      inheritedEventCount: SessionLogOffset(boundary + 1),
      meta: { cwd, isSeeded: true },
      agentOptions: this.agent.model.current()!,
    });
  }

  /**
   * Fork the session at a boundary and switch to the forked session,
   * handling cwd mismatch by offering to change to the forked session's cwd.
   */
  async switchToForkedSession(
    boundary: number,
  ): Promise<{ sessionId: string; cwdChanged: boolean; newCwd?: string }> {
    this.assertForkable(boundary);
    const currentCwd = await this.cd();
    const child = await this.createForkedAgent(boundary, currentCwd);
    await this.adoptForkedChild(child);
    // The child session already has its own cwd from the fork; the TUI is told
    // about the change so it can offer to follow, it does not follow itself.
    const childCwd = await this.cd();
    const cwdChanged = childCwd !== currentCwd;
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
    const [files, skills, children] = await this.referenceSources(query, cwd, signal);
    const needle = query.replace(/^(skill|agent):/, '').toLowerCase();
    return [
      ...this.fileReferences(files),
      ...this.skillReferences(query, needle, skills),
      ...this.subagentReferences(query, needle, children),
    ];
  }

  /** `@path` mentions for the matched files; a file with no mention shape is skipped. */
  private fileReferences(files: readonly { path: string; kind: string }[]): AutocompleteItem[] {
    return files.flatMap((file) => {
      const value = formatFileMention(file as Parameters<typeof formatFileMention>[0], false);
      return value
        ? [
            {
              value,
              label: '@' + file.path + (file.kind === 'directory' ? '/' : ''),
              description: file.kind,
            },
          ]
        : [];
    });
  }

  /** The three mention sources for `references`: files, skills, subagents. */
  private async referenceSources(query: string, cwd: string, signal: AbortSignal) {
    const skipFiles = query.startsWith('skill:') || query.startsWith('agent:');
    return Promise.all([
      skipFiles ? [] : (this.ctx.get('fileReferences')?.list(this.agent, query, signal) ?? []),
      this.ctx.get('skills')?.list({ scope: this.agent, cwd, signal }) ?? [],
      this.ctx.get('subagents')?.listDescendants(this.agent.session.id, signal) ?? [],
    ]);
  }

  private skillReferences(
    query: string,
    needle: string,
    skills: readonly {
      name: string;
      description: string;
      invocation: { userInvocable: boolean };
    }[],
  ): AutocompleteItem[] {
    const wanted = !query.startsWith('agent:');
    const hits = skills.filter(
      (skill) =>
        wanted && skill.invocation.userInvocable && skill.name.toLowerCase().includes(needle),
    );
    return hits.map((skill) => ({
      value: '/' + skill.name,
      label: '@skill:' + skill.name,
      description: skill.description,
    }));
  }

  private subagentReferences(
    query: string,
    needle: string,
    children: readonly SubagentDescendantListEntry[],
  ): AutocompleteItem[] {
    return children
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
      }));
  }

  async choices(
    kind: 'sessions' | 'directories' | 'mode' | 'permissions',
    value?: string,
  ): Promise<ChoiceSet> {
    if (kind === 'sessions') return this.sessionChoices();
    if (kind === 'directories') return this.directoryChoices();
    if (kind === 'mode') return this.modeChoices(value);
    return this.permissionChoices(value);
  }

  /** Resumable sessions, pinned first, excluding the connected one. */
  private async sessionChoices(): Promise<ChoiceSet> {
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

  /** Directories under the cwd, with the parent entry first. */
  private async directoryChoices(): Promise<ChoiceSet> {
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

  /** The plan-mode switch: set the requested mode, then report the active one. */
  private modeChoices(value?: string): ChoiceSet {
    const agent = this.agent;
    const mode = this.ctx.get('planMode');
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

  /** The permission preset catalog, with the requested preset applied first. */
  private permissionChoices(value?: string): ChoiceSet {
    const agent = this.agent;
    const presets = this.ctx.get('permissionPresets');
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
    const fromAuthorization = this.authorizedAuthProviders();
    const known = new Set([...fromAuthorization.map((item) => item.value), 'deepseek-official']);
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
    const route = provider ?? this.handle?.agent.model.current()?.provider;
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
    const route = provider ?? this.handle?.agent.model.current()?.provider;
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
    this.authFailed = false;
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

  private async checkConnection() {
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
      if (state.failure && isAuthFailure(state.failure)) this.authFailed = true;
      if (await this.reauthForRetry(state.failure, attempt, signal, current.provider)) continue;
      if (state.failure) throw new Error(`[${state.failure.code}] ${state.failure.message}`);
      if (!state.finished) throw new Error('Model connection check did not finish.');
      await this.recordConnection(state, current, signal);
      this.authFailed = false;
      return;
    }
  }

  /**
   * Run a probe under its own tracked activity, combining the caller's signal
   * with the activity's. The activity is always released, and the current
   * activity pointer is cleared when this probe owned it.
   */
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
      this.activities.delete(activity);
      if (this.activity === activity) this.activity = undefined;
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
  async stats(connect = false, onSnapshot?: (stats: SessionStats) => void): Promise<SessionStats> {
    // A connection check sends a real (1-token) request. Running one while a
    // turn is streaming doubles the request rate against the same account, so
    // the probe is skipped for a busy agent and only local facts are reported.
    if (connect && this.agent.status === 'running') connect = false;
    if (connect) await this.probeConnectionForStats(onSnapshot);
    if (this.authFailed) throw new Error('Login failed. Run /login.');
    const current = this.agent.model.current()!;
    const info = await this.ctx.llm.resolveModelInfo(current.provider, current.model);
    const values = this.ctx.sessionProjections.snapshot(this.agent.session, [
      'tokenUsage',
      'contextPressure',
    ]).values;
    const conversation = latestRequestStats(this.agent.session.snapshotEvents());
    const probe = conversation.latest ? undefined : this.connection;
    return this.statsSnapshot(current, info, values, conversation, probe);
  }

  /** The optional live probe: a local snapshot first, then the real request. */
  private async probeConnectionForStats(onSnapshot?: (stats: SessionStats) => void): Promise<void> {
    if (onSnapshot && !this.authFailed) onSnapshot(await this.stats());
    await this.checkConnection();
    this.limits = await this.readConnectionLimits(this.agent.model.current()!.provider);
  }

  /** Assemble the status row: model, session, settings, limits, usage, probe. */
  private async statsSnapshot(
    current: { provider: string; model: string; reasoningEffort?: string },
    info: StatsModelInfo,
    values: { tokenUsage?: SessionStats['totals']; contextPressure?: StatsContextPressure },
    conversation: ReturnType<typeof latestRequestStats>,
    probe: NonNullable<Runtime['connection']> | undefined,
  ): Promise<SessionStats> {
    return {
      model: this.statsModelInfo(current, info),
      session: { id: this.agent.session.id, directory: await this.cd() },
      settings: this.statsSettings(),
      limits: this.limits,
      totals: values.tokenUsage ?? EMPTY_TOKEN_USAGE,
      context: this.statsContextValues(values, info),
      ...conversation,
      ...statsConnectionFacts(probe),
    };
  }

  /** Quota facts for the active route, resolved through the provider's own checker. */
  private async readConnectionLimits(provider: string): Promise<SessionStats['limits']> {
    return readLimits(this.ctx.credentials, provider, this.options.signal, (route, record) =>
      this.resolveRouteApiKey(route, record),
    );
  }

  /** The api-key checker a route uses, seeded with the stored credential when present. */
  private async resolveRouteApiKey(
    provider: string,
    record: CredentialRecord | undefined,
  ): Promise<string | undefined> {
    const catalog = builtinProviders().find((item) => item.id === provider);
    const auth = await catalog?.auth.apiKey?.resolve({
      ctx: {
        env: async (name) => (await this.ctx.credentials.resolve(credentialRef(name)))?.value,
        fileExists: async () => false,
      },
      credential:
        record?.kind === 'api-key'
          ? { type: 'api_key' as const, key: record.key, env: record.env }
          : undefined,
      signal: this.options.signal ?? new AbortController().signal,
    });
    return auth?.auth.apiKey;
  }

  private statsModelInfo(
    current: { provider: string; model: string; reasoningEffort?: string },
    info: StatsModelInfo,
  ): SessionStats['model'] {
    return {
      provider: current.provider,
      name: current.model,
      effort:
        current.reasoningEffort ??
        info.reasoning?.defaultEffort ??
        (info.reasoning?.efforts.length ? 'Provider default' : undefined),
      maxOutput: this.agent.options.maxTokens ?? info.defaultMaxTokens,
    };
  }

  /** Context pressure, with the provider window as the fallback when the projection lacks one. */
  private statsContextValues(
    values: { contextPressure?: StatsContextPressure },
    info: StatsModelInfo,
  ): SessionStats['context'] {
    const pressure = values.contextPressure ?? {};
    return {
      ...pressure,
      ...(pressure.contextWindow === undefined && info.context?.contextWindow
        ? { contextWindow: info.context?.contextWindow }
        : {}),
    };
  }

  /** The mode, permission preset, and resolved policy shown in the status row. */
  private statsSettings(): SessionStats['settings'] {
    const permissions = this.ctx.get('permissionPresets');
    const preset = permissions?.current(this.agent.session);
    const policy = preset && preset !== 'custom' ? permissions?.resolve(preset) : undefined;
    return {
      mode: this.statsMode(),
      permission: preset,
      sandbox: policy?.sandbox,
      approval: policy?.approval,
    };
  }

  /** The plan mode the status row shows: 'Plan' when one is pending or active. */
  private statsMode(): 'Plan' | 'Default' | undefined {
    const mode = this.ctx.get('planMode')?.get(this.agent);
    if (mode === undefined) return undefined;
    return (mode.pending ?? mode.active) ? 'Plan' : 'Default';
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
    const mime = imageMediaType(path);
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
    this.activity = activity;
    const signal = this.options.signal
      ? AbortSignal.any([activity.signal, this.options.signal])
      : activity.signal;
    return {
      signal,
      release: () => {
        if (this.activity === activity) this.activity = undefined;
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
        if (event.agent === agent) state.failure = event.error;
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
    const ctx = this.ctx;
    const subject = ctx.agents.get(session.id);
    if (session !== agent.session && (!subject || !this.owns(subject))) return;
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
    else await this.runMessageInput(text, attachments, options, signal);
    return { commandError: false };
  }

  /** Whether the input names a user-invocable skill rather than a command. */
  private async isUserSkill(
    skillName: string,
    leading: string | undefined,
    signal: AbortSignal,
  ): Promise<boolean> {
    const ctx = this.ctx;
    if (leading === undefined || resolveCommand(leading, ctx.commands.list(this.agent)))
      return false;
    const skills = await ctx
      .get('skills')
      ?.list({ scope: this.agent, cwd: await this.cd(), signal });
    return skills?.some((s) => s.name === skillName && s.invocation.userInvocable) ?? false;
  }

  /** The dsh command path: attachments must be images, then the command runs. */
  private async runCommandInput(
    text: string,
    attachments: AdmittedPromptContentPart[],
    signal: AbortSignal,
  ): Promise<{ commandText?: string; commandError: boolean }> {
    const ctx = this.ctx;
    const agent = this.agent;
    const submitted = await this.readCommandAttachments(attachments, signal);
    const match = /^\s*\/([^\s]+)([\s\S]*)$/.exec(text)!;
    const command = resolveCommand(match[1], ctx.commands.list(agent));
    if (!command) throw new Error(`Unknown dsh command: /${match[1]}.`);
    const execution = await ctx.commands.execute(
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
    const ctx = this.ctx;
    const skillDef = await ctx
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
    options: RunOptions,
    signal: AbortSignal,
  ): Promise<void> {
    const provider = this.agent.model.current()?.provider;
    if (provider !== undefined && !(await this.hasCredentials(provider, signal)))
      throw new Error(
        options.authenticate === false
          ? `Login required. Run dspi login ${provider} in a terminal first.`
          : `Not logged in to ${provider}. Run /login ${provider}.`,
      );
    this.agent.followup(
      createUserMessage({
        content: [{ type: 'text', text }, ...attachments],
        source: { kind: 'user' },
      }),
    );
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
        this.runOutcomeFacts(events, prepared, assistant, attempt, error),
      ),
      events,
    };
  }

  /** The facts the finish reason is decided from, read once off the log. */
  private runOutcomeFacts(
    events: SessionEvent[],
    prepared: { commandError: boolean },
    assistant: Extract<SessionEvent, { type: 'assistant/message' }> | undefined,
    attempt: Extract<SessionEvent, { type: 'assistant/attempt' }> | undefined,
    error: { message: string } | undefined,
  ) {
    const end = lastEventOf(events, 'turn/end');
    return {
      aborted: end !== undefined && end.data.reason.kind === 'aborted',
      commandError: prepared.commandError,
      error,
      assistant,
      attempt,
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
  }): RunResult['finishReason'] {
    if (facts.aborted) return 'aborted';
    if (facts.commandError) return 'error';
    const { error, assistant, attempt } = facts;
    if (error && (!assistant || attempt!.seq > assistant.seq)) return 'error';
    return 'completed';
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
    this.releaseSessionResources();
    this.closing = handle.dispose();
    try {
      await this.closing;
    } finally {
      if (this.handle === handle) this.handle = undefined;
      this.closing = undefined;
    }
  }

  /**
   * Drop everything bound to the session being closed: the OpenCode free-lane
   * ids (cleared whole — one Runtime manages at most one session), the loop
   * and vibe continuations, granted hooks, and tracked activities. Best-effort
   * by design: a half-initialized handle must not block close.
   */
  private releaseSessionResources(): void {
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
  }
}
/** The model emits tool arguments as a raw JSON string; a partial or malformed
 * stream has no usable arguments yet, so fall back to an empty object. */
/**
 * What the login surface renders for one authorization question: the seam's
 * wording trimmed of its trailing colon, titled with the provider's name, and
 * — for the Codex method select — relabelled in the human's terms.
 */
export function authPromptDisplay(
  params: Record<string, unknown>,
  providerLabel: string,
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

/** What one folded tool event asks the UI to render. */
type FoldedToolEvent =
  | { method: 'tool_execution_start'; params: ToolExecutionStartParams }
  | { method: 'tool_execution_update'; params: ToolExecutionUpdateParams }
  | { method: 'tool_execution_end'; params: ToolExecutionEndParams };

/**
 * Fold one tool session event into the UI event descriptor to emit, or
 * `undefined` for non-tool events. DSH logs a `tool/call` (raw arguments) and
 * a `tool/result` (content, failure state, tool-private meta); the UI renders
 * them as one card — pending on the first call, updated while the arguments
 * stream, settled on the result. A replayed log drives the same fold.
 */
export function toolEventFromSessionEvent(
  event: SessionEvent,
  options?: { isFirstCall?: boolean },
): FoldedToolEvent | undefined {
  if (event.type === 'tool/call') {
    const callId = String(event.data.callId);
    const args = parseArguments(event.data.arguments);
    return options?.isFirstCall
      ? {
          method: 'tool_execution_start',
          params: { toolName: event.data.name, toolCallId: callId, args },
        }
      : {
          method: 'tool_execution_update',
          params: { toolCallId: callId, partialResult: { args } },
        };
  }
  if (event.type === 'tool/result') return toolResultEvent(event);
  return undefined;
}

/** The tool/result fold: content, failure state, and the presenter's meta. */
function toolResultEvent(event: SessionEvent & { type: 'tool/result' }): FoldedToolEvent {
  const callId = String(event.data.message.toolCallId);
  const isError = event.data.message.isError === true;
  return {
    method: 'tool_execution_end',
    params: {
      toolCallId: callId,
      result: {
        content: event.data.message.content,
        isError,
        ...(event.data.meta === undefined ? {} : { meta: event.data.meta }),
      },
      isError,
    },
  };
}

/** The flow's login methods, relabelled from the seam's ids to the human's terms. */
function authMethodOptions(methods: readonly { id: string; label: string }[]) {
  return methods.map((entry) => ({
    ...entry,
    label:
      entry.id === 'oauth'
        ? 'Log in with your account'
        : entry.id === 'api-key'
          ? 'Use an API key'
          : entry.label,
    description: entry.label,
  }));
}

/** Routes that prompt for an API key: the credential ref and its prompt text. */
const KEYED_LOGIN_REFS: Record<string, { ref: string; message: string }> = {
  'deepseek-official': { ref: 'DEEPSEEK_API_KEY', message: 'DeepSeek API key' },
  [KILO_PROVIDER_ID]: { ref: KILO_API_KEY_ENV, message: 'Kilo API key' },
};

/** Routes that seat a public placeholder credential without prompting. */
const FREE_LOGIN_REFS: Record<string, string> = {
  [OFM_KILO_PROVIDER_ID]: OFM_KILO_API_KEY_ENV,
  [OFM_OPENCODE_PROVIDER_ID]: 'OFM_OPENCODE_SDK_API_KEY',
};

/** The model facts the status row shows, as `statsModelInfo` reads them. */
type StatsModelInfo = {
  reasoning?: { defaultEffort?: string; efforts: readonly unknown[] };
  defaultMaxTokens?: number;
  context?: { contextWindow?: number };
};

/** Context pressure as `statsContextValues` reads it. */
type StatsContextPressure = { contextWindow?: number } | undefined;

/** The last connection probe's facts, labeled for the status row. */
function statsConnectionFacts(probe: NonNullable<Runtime['connection']> | undefined) {
  if (!probe) return {};
  return {
    latest: probe.latest,
    generationMs: probe.generationMs,
    outputTokensPerSecond: probe.outputTokensPerSecond,
    latestSource: 'connection check' as const,
  };
}

/** The zeroed usage a session with no recorded tokens reports. */
const EMPTY_TOKEN_USAGE = {
  uncachedInputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 0,
};

/** The last event of a kind in a turn's log, if the turn produced one. */
function lastEventOf<T extends SessionEvent['type']>(
  events: readonly SessionEvent[],
  type: T,
): Extract<SessionEvent, { type: T }> | undefined {
  return events.findLast((event) => event.type === type) as
    | Extract<SessionEvent, { type: T }>
    | undefined;
}

/** One rendered question through the login surface. */
type AuthPrompt = (params: Record<string, unknown>, promptSignal?: AbortSignal) => Promise<string>;

/** What one turn's setup hands its execution. */
interface RunOpening {
  commandInput: boolean;
  concurrent: boolean;
  scope: ReturnType<Runtime['openRunScope']> | undefined;
  events: SessionEvent[];
  state: RunState;
  disposers: (() => void)[];
}

/** Record a chosen select answer, so a step back replays it. */
function rememberSelection(state: AuthPromptState, answer: string): void {
  state.selections.push(answer);
  state.cursor++;
}

/** The mutable state the auth prompt adapter shares with its attempt loop. */
interface AuthPromptState {
  /** Answers already chosen at selects, so a step back replays them. */
  selections: string[];
  /** How many replay answers this attempt already handed out. */
  cursor: number;
  /** Set when a decline unwound one selection (a step back, not an exit). */
  goingBack: boolean;
}

/** What one folded tool event asks the UI to render. */
interface RunState {
  /** The agent error captured mid-turn, thrown after the wait. */
  failure?: unknown;
  /** Whether the auth-retry hook already fired (it fires at most once). */
  retriedAuth: boolean;
  /** Whether the caller forbade interactive authentication (`/login` hint instead). */
  commandAuthDisabled: boolean;
}

/** Whether a probe chunk carries model output (answer text or reasoning). */
function isProbeDelta(chunk: { type: string; text?: string }): boolean {
  return chunk.type === 'text-delta' || chunk.type === 'reasoning-delta';
}

/** The accumulated state of one one-token probe request. */
interface ProbeState {
  firstToken?: number;
  latest?: TokenUsage;
  failure?: { code: string; status?: number; message: string };
  finished: boolean;
  finishedAt?: number;
}

/** The user prompt text that started the turn at `seq`, as fork-point metadata. */
function turnPromptText(events: readonly SessionEvent[], seq: number): string {
  const prompt = events.findLast(
    (item) => item.seq < seq && item.type === 'user/message' && item.data.source?.kind === 'user',
  );
  return prompt?.type === 'user/message'
    ? prompt.data.content
        .filter((part) => part.type === 'text')
        .map((part) => part.text)
        .join(' ')
    : '';
}

const IMAGE_MEDIA_TYPES: Record<string, ImageMediaType> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

/** The image media type for a path by extension, or undefined when not an image. */
function imageMediaType(path: string): ImageMediaType | undefined {
  return IMAGE_MEDIA_TYPES[path.split('.').at(-1)?.toLowerCase() ?? ''];
}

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
  // A non-positive limit used to spawn zero workers and silently process
  // nothing. Clamp to 1 so the exported helper always makes progress; the
  // only caller passes a positive constant, this guards future ones.
  const failures = await runBoundedPool(items, Math.max(1, Math.floor(limit)), task);
  if (failures.length > 0)
    throw new AggregateError(
      failures,
      `mapWithConcurrency: ${failures.length} of ${items.length} items failed`,
    );
}

/**
 * Run `task` over `items` with at most `limit` in flight, collecting (not
 * throwing) failures so every item still completes. Sequential below the
 * limit, worker-pool above it — the pool shares a cursor instead of slicing,
 * so a fast item cannot leave a worker idle while another lags.
 */
async function runBoundedPool<T>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<void>,
): Promise<unknown[]> {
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
    return failures;
  }
  await drainWithWorkers(items, Math.min(limit, items.length), run);
  return failures;
}

/** Shared-cursor worker pool: workers pull the next item, not a fixed slice. */
async function drainWithWorkers<T>(
  items: readonly T[],
  workers: number,
  run: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const worker = async (): Promise<void> => {
    while (cursor < items.length) await run(items[cursor++]!);
  };
  await Promise.all(Array.from({ length: workers }, worker));
}
