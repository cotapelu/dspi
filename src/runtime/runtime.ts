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
import type { ReasoningEffortId, TokenUsage } from '@deepseek-ai/dsh-llm';
import { LoopMode } from './loop-mode.ts';
import type { LoopConfig, LoopStatus } from './loop-mode.ts';
import { HookHost } from './hook-host.ts';
import { VibeMode } from './vibe-mode.ts';
import { RuntimeAuth } from './runtime-auth.ts';
import { RuntimeMCP } from './runtime-mcp.ts';
import { RuntimeSessionRef } from './runtime-session-ref.ts';
import { RuntimeTokenMeter } from './runtime-token-meter.ts';
import { RuntimeFS } from './runtime-fs.ts';
import { RuntimePluginManager } from './runtime-plugin-manager.ts';
import { RuntimeTelemetry } from './runtime-telemetry.ts';
import { RuntimeActionCards } from './runtime-action-cards.ts';
import { RuntimeGoals } from './runtime-goals.ts';
import { RuntimeLoop } from './runtime-loop.ts';
import { RuntimeVibe } from './runtime-vibe.ts';
import { RuntimeHooks } from './runtime-hooks.ts';
import { RuntimeSchedule } from './runtime-schedule.ts';
import { RuntimeSessionLogDeepSeek } from './runtime-session-log-deepseek.ts';
import { RuntimeComputerUse } from './runtime-computer-use.ts';
import { RuntimeConfigEditor } from './runtime-config-editor.ts';
import { RuntimePluginMarket } from './runtime-plugin-market.ts';
import { RuntimePtc } from './runtime-ptc.ts';
import { RuntimeMcpResources } from './runtime-mcp-resources.ts';
import { RuntimePluginRecommendations } from './runtime-plugin-recommendations.ts';
import { RuntimeDeepSeekAccount } from './runtime-deepseek-account.ts';
import { RuntimeOfficeKit } from './runtime-office-kit.ts';
import { RuntimeCompaction } from './runtime-compaction.ts';
import type { VibeLevel } from './vibe-mode.ts';
import {
  credentialRef,
  type CredentialInfo,
  type CredentialRecord,
} from '@deepseek-ai/dsh-credentials';
import { UserQuestionError } from '@deepseek-ai/dsh-user-questions';

import type { AdmittedPromptContentPart, ImageMediaType } from '@deepseek-ai/dsh-attachment';
import type { SubagentDescendantListEntry } from '@deepseek-ai/dsh-subagent';
import type { SessionLogSnapshot } from '@deepseek-ai/dsh-session-query';
import type ShellExecutor from '@deepseek-ai/dsh-shell';
import type { ShellRunResult } from '@deepseek-ai/dsh-shell';
import type { ApprovalService } from '@deepseek-ai/dsh-user-approval';
import type {
  CompactionEngine,
  CompactionResult,
  CompactionTrigger,
} from '@deepseek-ai/dsh-compaction';
import type { UserQuestionService } from '@deepseek-ai/dsh-user-questions';

// Phase 2: High Priority services
import type McpServerManager from '@deepseek-ai/dsh-mcp-manager';
import type { McpManagedServerView, McpServerRegistration } from '@deepseek-ai/dsh-mcp-manager';
import type { McpProbeOptions, McpProbeResult } from '@deepseek-ai/dsh-mcp-client';
import type { SessionReferenceResolver } from '@deepseek-ai/dsh-session-reference';
import type { GoalService, GoalView } from '@deepseek-ai/dsh-goal';
import type { ActionCards, ActionCardKind } from '@deepseek-ai/dsh-action-cards';
import type { SessionTelemetryBackend } from '@deepseek-ai/dsh-session-telemetry';
import type { PluginManager } from '@deepseek-ai/dsh-plugin-manager';
import type { TokenMeter } from '@deepseek-ai/dsh-token-meter';
import type FileSystem from '@deepseek-ai/dsh-fs';

// Phase 3: Medium Priority services
import type { Lsp } from '@deepseek-ai/dsh-lsp';
import type { ScheduleService } from '@deepseek-ai/dsh-schedule';
import type { SessionLogDeepSeekService } from '@deepseek-ai/dsh-session-log-deepseek';
import type ComputerUseRegistry from '@deepseek-ai/dsh-computer-use';
import type ConfigEditor from '@deepseek-ai/dsh-config-editor';
import type PluginMarket from '@deepseek-ai/dsh-plugin-market';
import type { MarketIndexSummary } from '@deepseek-ai/dsh-plugin-market';
import type { PtcRuntime } from '@deepseek-ai/dsh-ptc-runtime';

// Phase 4: Low/Optional services
import type { McpResourceRuntime } from '@deepseek-ai/dsh-mcp-resources';
import type { PluginRecommendations } from '@deepseek-ai/dsh-plugin-recommendations';
import type { DeepSeekAccount } from '@deepseek-ai/dsh-deepseek-account';
import type { OfficeKit } from '@deepseek-ai/dsh-office-kit';

import type { CommandDescriptor, CommandSubmitAttachment } from '@deepseek-ai/dsh-commands/types';
import { resolveCommand } from '@deepseek-ai/dsh-commands/builtin';
import { randomUUID } from 'node:crypto';
import { readFile, stat, readdir } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { latestRequestStats } from '../utils/stats.ts';
import { readLimits, type AccountLimits } from '../utils/limits.ts';
import { MAX_FILE_SIZE, MAX_JOB_OUTPUT_LENGTH, MAX_OFM_SESSION_IDS } from '../utils/constants.ts';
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
export const CUSTOM_AUTH_PROVIDERS: readonly AuthProvider[] = [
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
  ChoiceSet,
  SessionStats,
  ToolDefinition,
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
  SandboxExecutionPolicy,
  PatchHunk,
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
  ChoiceSet,
  SessionStats,
  SubagentInfo,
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
  SandboxExecutionPolicy,
  PatchHunk,
} from './contract.ts';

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
  /** Route credentials, login/logout, auth retry and the connection probe. */
  private runtimeAuth!: RuntimeAuth;
  /** MCP server management. */
  private runtimeMcp!: RuntimeMCP;
  /** Session reference resolver. */
  private runtimeSessionRef!: RuntimeSessionRef;
  /** Token meter for context pressure and token measurement. */
  private runtimeTokenMeter!: RuntimeTokenMeter;
  /** Filesystem operations. */
  private runtimeFs!: RuntimeFS;
  /** Plugin manager for profile composition. */
  private runtimePluginManager!: RuntimePluginManager;
  /** Session telemetry for event capture. */
  private runtimeTelemetry!: RuntimeTelemetry;
  /** Action cards for interactive action cards. */
  private runtimeActionCards!: RuntimeActionCards;
  /** Session goals. */
  private runtimeGoals!: RuntimeGoals;
  /** Loop mode for automatic continuation. */
  private runtimeLoop!: RuntimeLoop;
  /** Vibe mode for delegation latitude. */
  private runtimeVibe!: RuntimeVibe;
  /** Hook host for extension surface. */
  private runtimeHooks!: RuntimeHooks;
  /** Schedule service for reminders and recurring tasks. */
  private runtimeSchedule!: RuntimeSchedule;
  /** Session log DeepSeek service for incremental log uploads. */
  private runtimeSessionLogDeepSeek!: RuntimeSessionLogDeepSeek;
  /** Computer use registry for computer use providers. */
  private runtimeComputerUse!: RuntimeComputerUse;
  /** Config editor for persistent profile configuration edits. */
  private runtimeConfigEditor!: RuntimeConfigEditor;
  /** Plugin market for browsing and installing plugins. */
  private runtimePluginMarket!: RuntimePluginMarket;
  /** PTC runtime for executing model-written programs. */
  private runtimePtc!: RuntimePtc;
  /** MCP resources service for resource tools. */
  private runtimeMcpResources!: RuntimeMcpResources;
  /** Plugin recommendations for official plugin cards. */
  private runtimePluginRecommendations!: RuntimePluginRecommendations;
  /** DeepSeek account service for profile, balance, notifications. */
  private runtimeDeepSeekAccount!: RuntimeDeepSeekAccount;
  /** Office Kit for document conversion, rendering, recalculation. */
  private runtimeOfficeKit!: RuntimeOfficeKit;
  /** Compaction engine for session history summarization. */
  private runtimeCompaction!: RuntimeCompaction;
  authFailed = false;
  constructor(ctx: Context, options: RuntimeOptions = {}) {
    this.ctx = ctx;
    this.options = options;
    // Create hooks first (needed for loop-mode grant)
    this.hooks = new HookHost(ctx);
    this.runtimeHooks = new RuntimeHooks(ctx, this.hooks);
    this.attachRuntimeAuth(ctx);
    // Create loop mode, then grant its hook
    this.loopMode = new LoopMode(ctx);
    this.runtimeHooks.grantHooks('dspi.loop-mode', this.loopMode.manifest());
    // The vibe profile installs its prompt context on first arming, not here:
    // `systemPrompt` is a Phase 2 service and is not injected yet.
    this.vibeMode = new VibeMode(ctx);
    registerCommands(ctx);
    this.installApprovalHandler(ctx);
    this.installGatewayHeaderHandler(ctx);
    this.installUserQuestionHandler(ctx, options);
    this.attachRuntimeModules(ctx);
  }

  /** Attach all extracted runtime modules. */
  private attachRuntimeModules(ctx: Context): void {
    this.attachRuntimeMcp(ctx);
    this.attachRuntimeSessionRef(ctx);
    this.attachRuntimeTokenMeter(ctx);
    this.attachRuntimeFs(ctx);
    this.attachRuntimePluginManager(ctx);
    this.attachRuntimeTelemetry(ctx);
    this.attachRuntimeActionCards(ctx);
    this.attachRuntimeGoals(ctx);
    this.attachRuntimeLoop(ctx);
    this.attachRuntimeVibe(ctx);
    this.attachPhase3Modules(ctx);
    this.attachPhase4Modules(ctx);
  }

  /** Attach Phase 3 (Medium Priority) services. */
  private attachPhase3Modules(ctx: Context): void {
    this.attachRuntimeSchedule(ctx);
    this.attachRuntimeSessionLogDeepSeek(ctx);
    this.attachRuntimeComputerUse(ctx);
    this.attachRuntimeConfigEditor(ctx);
    this.attachRuntimePluginMarket(ctx);
    this.attachRuntimePtc(ctx);
    this.attachRuntimeCompaction(ctx);
  }

  /** Attach Phase 4 (Low/Optional) services. */
  private attachPhase4Modules(ctx: Context): void {
    this.attachRuntimeMcpResources(ctx);
    this.attachRuntimePluginRecommendations(ctx);
    this.attachRuntimeDeepSeekAccount(ctx);
    this.attachRuntimeOfficeKit(ctx);
  }

  /** Credentials, login/logout and the connection probe live in ./runtime-auth.ts. */
  private attachRuntimeAuth(ctx: Context): void {
    this.runtimeAuth = new RuntimeAuth({
      ctx,
      options: this.options,
      // A getter, not the object: `open()` swaps the callbacks instance.
      callbacks: () => this.callbacks,
      agentHandle: () => this.handle,
      activities: this.activities,
    });
    // `Runtime.authFailed` is a public field the TUI and tests read and write,
    // so the domain reports failures up instead of owning its own copy.
    this.runtimeAuth.onAuthFailed = (failed) => {
      this.authFailed = failed;
    };
  }

  /** MCP server management live in ./runtime-mcp.ts. */
  private attachRuntimeMcp(ctx: Context): void {
    this.runtimeMcp = new RuntimeMCP(ctx);
  }

  /** Session reference resolver live in ./runtime-session-ref.ts. */
  private attachRuntimeSessionRef(ctx: Context): void {
    this.runtimeSessionRef = new RuntimeSessionRef(ctx);
  }

  /** Token meter live in ./runtime-token-meter.ts. */
  private attachRuntimeTokenMeter(ctx: Context): void {
    this.runtimeTokenMeter = new RuntimeTokenMeter(ctx);
  }

  /** Filesystem operations live in ./runtime-fs.ts. */
  private attachRuntimeFs(ctx: Context): void {
    this.runtimeFs = new RuntimeFS(ctx);
  }

  /** Plugin manager live in ./runtime-plugin-manager.ts. */
  private attachRuntimePluginManager(ctx: Context): void {
    this.runtimePluginManager = new RuntimePluginManager(ctx);
  }

  /** Session telemetry live in ./runtime-telemetry.ts. */
  private attachRuntimeTelemetry(ctx: Context): void {
    this.runtimeTelemetry = new RuntimeTelemetry(ctx);
  }

  /** Action cards live in ./runtime-action-cards.ts. */
  private attachRuntimeActionCards(ctx: Context): void {
    this.runtimeActionCards = new RuntimeActionCards(ctx);
  }

  /** Goals live in ./runtime-goals.ts. */
  private attachRuntimeGoals(ctx: Context): void {
    this.runtimeGoals = new RuntimeGoals(ctx);
  }

  /** Loop mode live in ./runtime-loop.ts. */
  private attachRuntimeLoop(ctx: Context): void {
    this.runtimeLoop = new RuntimeLoop(ctx, this.loopMode);
  }

  /** Vibe mode live in ./runtime-vibe.ts. */
  private attachRuntimeVibe(ctx: Context): void {
    this.runtimeVibe = new RuntimeVibe(ctx, this.vibeMode);
  }

  /** Schedule live in ./runtime-schedule.ts. */
  private attachRuntimeSchedule(ctx: Context): void {
    this.runtimeSchedule = new RuntimeSchedule(ctx);
  }

  /** Session log DeepSeek live in ./runtime-session-log-deepseek.ts. */
  private attachRuntimeSessionLogDeepSeek(ctx: Context): void {
    this.runtimeSessionLogDeepSeek = new RuntimeSessionLogDeepSeek(ctx);
  }

  /** Computer use live in ./runtime-computer-use.ts. */
  private attachRuntimeComputerUse(ctx: Context): void {
    this.runtimeComputerUse = new RuntimeComputerUse(ctx);
  }

  /** Config editor live in ./runtime-config-editor.ts. */
  private attachRuntimeConfigEditor(ctx: Context): void {
    this.runtimeConfigEditor = new RuntimeConfigEditor(ctx);
  }

  /** Plugin market live in ./runtime-plugin-market.ts. */
  private attachRuntimePluginMarket(ctx: Context): void {
    this.runtimePluginMarket = new RuntimePluginMarket(ctx);
  }

  /** PTC runtime live in ./runtime-ptc.ts. */
  private attachRuntimePtc(ctx: Context): void {
    this.runtimePtc = new RuntimePtc(ctx);
  }

  /** MCP resources live in ./runtime-mcp-resources.ts. */
  private attachRuntimeMcpResources(ctx: Context): void {
    this.runtimeMcpResources = new RuntimeMcpResources(ctx);
  }

  /** Plugin recommendations live in ./runtime-plugin-recommendations.ts. */
  private attachRuntimePluginRecommendations(ctx: Context): void {
    this.runtimePluginRecommendations = new RuntimePluginRecommendations(ctx);
  }

  /** DeepSeek account live in ./runtime-deepseek-account.ts. */
  private attachRuntimeDeepSeekAccount(ctx: Context): void {
    this.runtimeDeepSeekAccount = new RuntimeDeepSeekAccount(ctx);
  }

  /** Office Kit live in ./runtime-office-kit.ts. */
  private attachRuntimeOfficeKit(ctx: Context): void {
    this.runtimeOfficeKit = new RuntimeOfficeKit(ctx);
  }

  /** Compaction live in ./runtime-compaction.ts. */
  private attachRuntimeCompaction(ctx: Context): void {
    this.runtimeCompaction = new RuntimeCompaction(ctx);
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
    return this.runtimeCompaction.getEngine();
  }

  /** User questions service for tool-facing human questions. */
  get userQuestions(): UserQuestionService {
    const svc = this.ctx.get('userQuestions');
    if (!svc)
      throw new Error('User questions service unavailable; deferred plugins not attached yet');
    return svc as UserQuestionService;
  }

  // ===== Compaction wrapper methods (delegating to ./runtime-compaction.ts) =====

  /** Check if compaction is needed and run it automatically. */
  async compactIfNeeded(
    trigger: CompactionTrigger,
    signal: AbortSignal,
  ): Promise<CompactionResult | null> {
    return this.runtimeCompaction.compactIfNeeded(this.agent, trigger, signal);
  }

  /** Explicitly trigger compaction now (for /compact command). */
  async compactNow(
    signal: AbortSignal,
    sourceCommandId?: string,
  ): Promise<CompactionResult | null> {
    return this.runtimeCompaction.compactNow(this.agent, signal, sourceCommandId);
  }

  // ===== Phase 2: High Priority services =====

  // MCP manager getter and wrapper methods delegated to ./runtime-mcp.ts

  /** MCP server manager for managing MCP servers. */
  get mcpManager(): McpServerManager {
    return this.runtimeMcp.getManager();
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
    return this.runtimeSessionRef.getResolver();
  }

  /** Goal service for session goals. */
  get goals(): GoalService {
    return this.runtimeGoals.getGoals();
  }

  /** Action cards service for interactive action cards. */
  get actionCards(): ActionCards {
    return this.runtimeActionCards.getActionCards();
  }

  /** Session telemetry backend for event capture. */
  get sessionTelemetry(): SessionTelemetryBackend {
    return this.runtimeTelemetry.getBackend();
  }

  /** Plugin manager for managing profile composition. */
  get pluginManager(): PluginManager {
    return this.runtimePluginManager.getManager();
  }

  /** Token meter for context pressure and token measurement. */
  get tokenMeter(): TokenMeter {
    return this.runtimeTokenMeter.getMeter();
  }

  /** Filesystem service for file operations. */
  get fs(): FileSystem {
    return this.runtimeFs.getFs();
  }

  // ===== MCP Manager wrapper methods (delegating to ./runtime-mcp.ts) =====

  /** List all managed MCP servers. */
  listMcpServers(): McpManagedServerView[] {
    return this.runtimeMcp.listMcpServers();
  }

  /** Register a new MCP server (plugin lifetime). */
  registerMcpServer(name: string, entry: McpServerRegistration): () => void {
    return this.runtimeMcp.registerMcpServer(name, entry);
  }

  /** Watch MCP server status changes. */
  watchMcpServers(signal: AbortSignal): AsyncIterable<McpManagedServerView[]> {
    return this.runtimeMcp.watchMcpServers(signal);
  }

  /** Restart an MCP server. */
  async restartMcpServer(name: string): Promise<void> {
    return this.runtimeMcp.restartMcpServer(name);
  }

  /** Probe an MCP server for management surface. */
  async probeMcpServer(name: string, options?: McpProbeOptions): Promise<McpProbeResult> {
    return this.runtimeMcp.probeMcpServer(name, options);
  }

  /** Probe an MCP server from client. */
  async probeMcpServerFromClient(name: string, signal: AbortSignal): Promise<McpProbeResult> {
    return this.runtimeMcp.probeMcpServerFromClient(name, signal);
  }

  /** Disarm current goal. */
  disarmGoal(): GoalView | undefined {
    return this.runtimeGoals.disarmGoal(this.agent);
  }

  // ===== Loop mode wrapper methods (delegating to ./runtime-loop.ts) =====

  /** Arm the automatic continuation loop for the current agent. */
  startLoop(config: LoopConfig = {}): void {
    this.runtimeLoop.start(this.agent, config);
  }

  /** Stop the loop for the current agent and withdraw any pending round. */
  stopLoop(): void {
    this.runtimeLoop.stop(this.agent);
  }

  /** Read the loop's live status for the current agent. */
  loopStatus(): LoopStatus {
    return this.runtimeLoop.status(this.agent);
  }

  // ===== Vibe mode wrapper methods (delegating to ./runtime-vibe.ts) =====

  /** Arm the vibe profile for the current agent. */
  startVibe(level: VibeLevel = 'build'): void {
    this.runtimeVibe.start(this.agent, level);
  }

  /** Stop the vibe profile for the current agent. */
  stopVibe(): void {
    this.runtimeVibe.stop(this.agent);
  }

  /** Read the vibe profile's live status for the current agent. */
  vibeStatus(): { enabled: boolean; level: VibeLevel } {
    return this.runtimeVibe.status(this.agent);
  }

  // ===== Action Cards wrapper methods =====

  /** Register an action card kind. */
  registerActionCardKind<Details>(kind: ActionCardKind<Details>): () => void {
    return this.actionCards.register(kind);
  }

  /** Resolve a path to FsTarget. */
  async resolveFsPath(
    path: string,
    opts?: { cwd?: string; signal?: AbortSignal },
  ): Promise<FsTarget> {
    return this.runtimeFs.resolveFsPath(path, opts);
  }

  /** Read text file. */
  async readTextFs(target: FsTarget, signal?: AbortSignal): Promise<string> {
    return this.runtimeFs.readTextFs(target, signal);
  }

  // ===== Filesystem wrapper methods (delegating to ./runtime-fs.ts) =====

  /** Watch a file or directory. */
  async watchFs(
    target: FsTarget,
    changed: (error?: Error) => void,
    signal: AbortSignal,
  ): Promise<() => Promise<void>> {
    return this.runtimeFs.watchFs(target, changed, signal);
  }

  /** Get process path for a target. */
  processFsPath(target: FsTarget): string {
    return this.runtimeFs.processFsPath(target);
  }

  /** Get process path from host path. */
  processFsPathFromHostPath(hostPath: string): string | undefined {
    return this.runtimeFs.processFsPathFromHostPath(hostPath);
  }

  /** Get file URL for a target. */
  fileUrl(target: FsTarget): string {
    return this.runtimeFs.fileUrl(target);
  }

  /** Check if parent contains child. */
  containsFs(parent: FsTarget, child: FsTarget): boolean {
    return this.runtimeFs.containsFs(parent, child);
  }

  /** Stat a target. */
  async statFs(target: FsTarget, signal?: AbortSignal): Promise<FsInfo | undefined> {
    return this.runtimeFs.statFs(target, signal);
  }

  /** Lstat a path. */
  async lstatFs(
    path: string,
    opts?: { cwd?: string },
    signal?: AbortSignal,
  ): Promise<FsPathInfo | undefined> {
    return this.runtimeFs.lstatFs(path, opts, signal);
  }

  /** Stream text file. */
  async streamTextFs(target: FsTarget, signal?: AbortSignal): Promise<AsyncIterable<string>> {
    return this.runtimeFs.streamTextFs(target, signal);
  }

  /** Read bytes with max cap. */
  async readBytesFs(
    target: FsTarget,
    signal: AbortSignal | undefined,
    maxBytes: number,
  ): Promise<Uint8Array> {
    return this.runtimeFs.readBytesFs(target, signal, maxBytes);
  }

  /** Read byte range. */
  async readByteRangeFs(
    target: FsTarget,
    range: { offset: number; length: number },
    signal?: AbortSignal,
  ): Promise<Uint8Array> {
    return this.runtimeFs.readByteRangeFs(target, range, signal);
  }

  /** List directory. */
  async listDirFs(target: FsTarget, signal?: AbortSignal): Promise<FsDirEntry[]> {
    return this.runtimeFs.listDirFs(target, signal);
  }

  /** Write text file. */
  async writeTextFs(
    target: FsTarget,
    content: string,
    expected?: FsWriteIntent,
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsWriteOutcome> {
    return this.runtimeFs.writeTextFs(target, content, expected, signal, sandboxPolicy);
  }

  /** Edit text file. */
  async editTextFs(
    target: FsTarget,
    edit: FsEditRequest,
    expected?: { version: FsVersion },
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsEditOutcome> {
    return this.runtimeFs.editTextFs(target, edit, expected, signal, sandboxPolicy);
  }

  /** Patch text file. */
  async patchTextFs(
    target: FsTarget,
    hunks: readonly PatchHunk[],
    expected?: { version: FsVersion },
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsEditOutcome> {
    return this.runtimeFs.patchTextFs(target, hunks, expected, signal, sandboxPolicy);
  }

  /** Delete file. */
  async deleteFileFs(
    target: FsTarget,
    expected?: { version: FsVersion },
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsDeleteOutcome> {
    return this.runtimeFs.deleteFileFs(target, expected, signal, sandboxPolicy);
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
    return this.runtimeFs.moveFileFs(source, destination, options, signal, sandboxPolicy);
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
    return this.runtimeSchedule.getSchedule();
  }

  /** Session log DeepSeek service for incremental log uploads. */
  get sessionLogDeepSeek(): SessionLogDeepSeekService {
    return this.runtimeSessionLogDeepSeek.getService();
  }

  /** Computer use registry for computer use providers. */
  get computerUse(): ComputerUseRegistry {
    return this.runtimeComputerUse.getService();
  }

  /** Config editor for persistent profile configuration edits. */
  get configEditor(): ConfigEditor {
    return this.runtimeConfigEditor.getService();
  }

  /** Plugin market for browsing and installing plugins. */
  get pluginMarket(): PluginMarket {
    return this.runtimePluginMarket.getService();
  }

  /** PTC runtime for executing model-written programs. */
  get ptcRuntime(): PtcRuntime {
    return this.runtimePtc.getService();
  }

  // ===== Computer Use wrapper methods (delegating to ./runtime-computer-use.ts) =====

  /** Get registered computer use provider name. */
  getComputerUseProviderName(): string | undefined {
    return this.runtimeComputerUse.getProviderName();
  }

  // ===== Plugin Market wrapper methods (delegating to ./runtime-plugin-market.ts) =====

  /** List plugin market indexes. */
  listPluginMarketIndexes(): MarketIndexSummary[] {
    return this.runtimePluginMarket.listIndexes();
  }

  // ===== PTC Runtime wrapper methods (delegating to ./runtime-ptc.ts) =====

  /** Get PTC runtime language. */
  getPtcRuntimeLanguage(): string {
    return this.runtimePtc.getLanguage();
  }

  // ===== Phase 4: Low/Optional services (delegating to extracted modules) =====

  /** MCP resources service for resource tools. */
  get mcpResources(): McpResourceRuntime {
    return this.runtimeMcpResources.getService();
  }

  /** Plugin recommendations for official plugin cards. */
  get pluginRecommendations(): PluginRecommendations {
    return this.runtimePluginRecommendations.getService();
  }

  /** DeepSeek account service for profile, balance, notifications. */
  get deepseekAccount(): DeepSeekAccount {
    return this.runtimeDeepSeekAccount.getService();
  }

  /** Office Kit for document conversion, rendering, recalculation. */
  get officeKit(): OfficeKit {
    return this.runtimeOfficeKit.getService();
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
    this.connectionFacts = undefined;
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
    // DSH 0.3.0-rc.3 renamed the projection-cache read API
    // (cachedSnapshot → checkpointRowsForHeader) and changed the row shape.
    // Reading titles through the new cache requires session-data decoding that
    // isn't worth the complexity here; treat every record as missing and let
    // readAuthoritativeTitles fetch them from the log.
    const titles = new Map<string, string>();
    const missing: SessionId[] = [];
    for (const record of records) missing.push(record.header.id);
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
    const catalog = presets.catalog();
    return {
      current: presets.current(agent.session),
      options: catalog.options.map(
        (option: { value: string; name: string; description: string }) => ({
          value: option.value,
          label: option.name,
          description: option.description,
        }),
      ),
    };
  }
  async cd(path?: string) {
    return path === undefined
      ? this.ctx.workingDirectory.ensure(this.agent)
      : this.ctx.workingDirectory.set(this.agent, path);
  }
  // ===== Credentials & auth (delegating to ./runtime-auth.ts) =====
  authProviders() {
    return this.runtimeAuth.authProviders();
  }
  getAuthorizationFlows() {
    return this.runtimeAuth.getAuthorizationFlows();
  }
  async credentialSource(provider?: string, signal?: AbortSignal) {
    return this.runtimeAuth.credentialSource(provider, signal);
  }
  async hasCredentials(provider?: string, signal?: AbortSignal) {
    return this.runtimeAuth.hasCredentials(provider, signal);
  }
  async ambientSources(provider?: string) {
    return this.runtimeAuth.ambientSources(provider);
  }
  async authenticate(
    signal?: AbortSignal,
    options?: { provider?: string; onAuth?: Callbacks['onAuth']; reauthenticate?: boolean },
  ) {
    return this.runtimeAuth.authenticate(signal, options);
  }
  async logout(provider: string) {
    return this.runtimeAuth.logout(provider);
  }
  async testModelConnection(provider: string, model: string, signal?: AbortSignal) {
    return this.runtimeAuth.testModelConnection(provider, model, signal);
  }
  /** The last connection probe's facts, for the status row. */
  get connectionFacts() {
    return this.runtimeAuth.connection;
  }
  set connectionFacts(value: typeof this.runtimeAuth.connection) {
    this.runtimeAuth.connection = value;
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
    const probe = conversation.latest ? undefined : this.connectionFacts;
    return this.statsSnapshot(current, info, values, conversation, probe);
  }

  /** The optional live probe: a local snapshot first, then the real request. */
  private async probeConnectionForStats(onSnapshot?: (stats: SessionStats) => void): Promise<void> {
    if (onSnapshot && !this.authFailed) onSnapshot(await this.stats());
    await this.runtimeAuth.probeConnection();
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
    this.runtimeHooks.dispose();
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
export function codexMethodOptions(options: readonly { id: string; label: string }[]) {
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
export function authMethodOptions(methods: readonly { id: string; label: string }[]) {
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
export const KEYED_LOGIN_REFS: Record<string, { ref: string; message: string }> = {
  'deepseek-official': { ref: 'DEEPSEEK_API_KEY', message: 'DeepSeek API key' },
  [KILO_PROVIDER_ID]: { ref: KILO_API_KEY_ENV, message: 'Kilo API key' },
};

/** Routes that seat a public placeholder credential without prompting. */
export const FREE_LOGIN_REFS: Record<string, string> = {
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
export type AuthPrompt = (
  params: Record<string, unknown>,
  promptSignal?: AbortSignal,
) => Promise<string>;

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
export function rememberSelection(state: AuthPromptState, answer: string): void {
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
export function isProbeDelta(chunk: { type: string; text?: string }): boolean {
  return chunk.type === 'text-delta' || chunk.type === 'reasoning-delta';
}

/** The accumulated state of one one-token probe request. */
/** The accumulated state of one one-token probe request. */
export interface ProbeState {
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
