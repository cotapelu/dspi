/**
 * dspi CONTRACT — the types that cross the FE/BE boundary.
 *
 * The interactive-mode layer (TUI) and the runtime layer (DSH bridge) both
 * import from here, so neither imports the other for types. Logic lives in
 * `runtime/runtime.ts` (implementation) and `runtime-events.ts` (events);
 * this file is types only by design.
 */

import type { ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import type { SessionEvent } from '@deepseek-ai/dsh-session';
import type {
  AskUserQuestionAnswer,
  AskUserQuestionItem,
  AskUserQuestionRequest,
} from '@deepseek-ai/dsh-user-questions';
import type { ApprovalService, ApprovalPolicy } from '@deepseek-ai/dsh-user-approval';
import type {
  CompactionEngine,
  CompactionAgentContext,
  ManualCompactAgentContext,
  CompactionResult,
  CompactionTrigger,
  ManualCompactionError,
} from '@deepseek-ai/dsh-compaction';
import type {
  UserQuestionService,
  TimedUserQuestionResult,
  UserQuestionError,
} from '@deepseek-ai/dsh-user-questions';

// Phase 2: High Priority services
import type McpServerManager from '@deepseek-ai/dsh-mcp-manager';
import type { McpManagedServerView, McpServerRegistration } from '@deepseek-ai/dsh-mcp-manager';
import type { McpProbeOptions, McpProbeResult, ReconnectConfig } from '@deepseek-ai/dsh-mcp-client';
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
  GoalProjection,
  GoalProjectionState,
} from '@deepseek-ai/dsh-goal';
import type {
  ActionCards,
  ActionCardId,
  ActionCardKind,
  ActionCardDecision,
  ActionCardView,
  ActionCardResult,
  ActionCardProposal,
  ActionCardVerb,
} from '@deepseek-ai/dsh-action-cards';
import type {
  SessionTelemetryBackend,
  SessionTelemetryRecord,
  SessionTelemetrySeverity,
  SessionTelemetrySharingStatus,
} from '@deepseek-ai/dsh-session-telemetry';
import type {
  PluginManager,
  PluginInfo,
  BundleInfo,
  BundleDetail,
  PluginSpecInspection,
  PluginVersionList,
  PluginUpdateResult,
  ChangeResult,
  InstallBundleOptions,
  UpdateBundleOptions,
  ListVersionsOptions,
  InspectOptions,
  PluginEntryId,
  PluginInstallRequestId,
  PluginInstallCancellation,
} from '@deepseek-ai/dsh-plugin-manager';
import type {
  TokenMeter,
  ContextPressureProjection,
  TokenMeasurement,
  TokenMeterConfig,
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
import type { ComputerUseProviderName } from '@deepseek-ai/dsh-computer-use/types';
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
import type {
  McpResourceRuntime,
  McpResourceProvider,
  McpResourceRequest,
} from '@deepseek-ai/dsh-mcp-resources';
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

import type { AutocompleteItem } from '@earendil-works/pi-tui';
import type { SessionStats } from '../utils/stats.ts';
import type { AdmittedPromptContentPart } from '@deepseek-ai/dsh-attachment';
import type { CommandDescriptor } from '@deepseek-ai/dsh-commands/types';
import type { CommandId } from '@deepseek-ai/dsh-commands';
import { SessionId, SESSION_FORMAT_VERSION } from '@deepseek-ai/dsh-session';
import { AuthorizationDeclinedError } from '@deepseek-ai/dsh-authorization';
import { activeAtToken } from '@deepseek-ai/dsh-file-reference/grammar';
import { dshCachePath } from '@deepseek-ai/dsh-home-paths';

export type { SessionStats };

/** Service for managing session titles. */
export type SessionTitleService = {
  get(session: import('@deepseek-ai/dsh-session').Session): { title: string } | undefined;
  rename(session: import('@deepseek-ai/dsh-session').Session, title: string): { title: string };
};

/** Session stat info from persistence. */
export type SessionStat = {
  header: {
    id: string;
    origin: string;
    cwd: string;
    createdAt: number;
  };
};

export type { AutocompleteItem };

/** A provider/model pair identifying the active route. */
export type Route = { provider: string; model: string };

/** Answer shape of an ask_user_question round: answers or a cancellation. */
export type QuestionResult = AskUserQuestionAnswer | { cancelled: true };

/** Where the credential for a route currently comes from. */
export type CredentialSource = {
  kind: 'environment' | 'store' | 'oauth' | 'ambient' | 'keyless' | 'none' | 'unknown';
  /** Human-readable description for notices. */
  label: string;
  /** Environment-variable name when `kind` is `environment`. */
  ref?: string;
};

/** Constructor options for the runtime wrapper. */
export type RuntimeOptions = {
  cwd?: string;
  dshHome?: string;
  reasoningEffort?: ReasoningEffortId;
  signal?: AbortSignal;
};

/** An approval request the UI must settle before a tool runs. */
export type ApprovalRequest = {
  toolName: string;
  reason?: string;
  displayReason?: { en: string; [locale: string]: string };
  callId?: string;
  signal?: AbortSignal;
};

/**
 * What the UI decided for one approval request.
 *
 * `allowed-always` is dspi's own extension: DSH's approval seam has no
 * persistent grant (see `ApprovalOutcome` in `@deepseek-ai/dsh-user-approval`),
 * so the runtime remembers the tool name for the session and answers every
 * later request with `allowed-once`.
 */
export type ApprovalOutcome = 'allowed-once' | 'allowed-always' | 'rejected' | 'cancelled';

/** UI hooks the runtime calls when it needs a human. */
export type Callbacks = {
  resume?: string;
  onAuth?: (
    method: string,
    params: Record<string, unknown>,
    signal?: AbortSignal,
  ) => Promise<unknown>;
  onApproval?: (params: ApprovalRequest) => Promise<{ outcome: ApprovalOutcome }>;
  onUserQuestion?: (
    request: AskUserQuestionRequest,
    context: { signal: AbortSignal },
  ) => Promise<QuestionResult>;
};

/** Terminal outcome of one run. */
export type RunResult = {
  sessionId: string;
  finalResponse: string;
  finishReason: 'completed' | 'error' | 'aborted';
  events: SessionEvent[];
};

/** Options for `run()`. */
export type RunOptions = {
  /** Whether to treat input as a slash command. */
  commands?: boolean;
  /** Whether to auto-authenticate on 401. */
  authenticate?: boolean;
};

/** The narrow TUI surface dspi's components and loaders actually consume. */
export interface TuiHost {
  requestRender(force?: boolean): void;
}

/** One row in the model catalog the interactive selector consumes. */
export interface CatalogModel {
  provider: string;
  id: string;
  name: string;
  [key: string]: unknown;
}

/**
 * The model-catalog surface the interactive selector was ported against.
 * `refresh` and `getError` are optional: a static catalog needs neither.
 *
 * The optional hooks are declared `this: void` — they never read instance
 * state — so callers may reference them unbound (e.g. to test presence).
 */
export interface ModelRuntime {
  getAvailableSnapshot(): CatalogModel[];
  getModel(provider: string, id: string): CatalogModel | undefined;
  getError?(this: void): string | undefined;
  refresh?(this: void, options: { signal: AbortSignal }): Promise<unknown>;
}

/** Opaque id type used by the session layer. */
export type SessionIdLike = string;

/** Current model selection with optional effort. */
export interface SelectionInfo extends Route {
  effort?: string;
}

/** Available reasoning efforts for the current model. */
export interface EffortsInfo {
  current: string;
  defaultEffort?: string;
  options: readonly string[];
}

/** One saved session shown in the session picker. */
export interface SessionSummary {
  id: string;
  title: string;
  directory?: string;
  archived: boolean;
  pinned: boolean;
  modified: number;
  messageCount: number;
}

/** A fork point (completed turn) for session forking. */
export interface ForkPoint {
  value: string;
  label: string;
  description: string;
}

/** Background job summary. */
export interface JobInfo {
  id: string;
  label: string;
  status: string;
  owner: string;
  progress?: string;
}

/**
 * One discovered subagent child (DSH's recursive catalog walk).
 * `activity` observes a resident Session right now — it is deliberately not
 * a durable outcome and never a continuation guarantee.
 */
export interface SubagentInfo {
  id: string;
  /** Durable creation label when the child carries one. */
  label: string;
  /** Slash-separated names from the requested root, when the child is named. */
  path?: string;
  /** Edge distance from the root; direct children are `1`. */
  depth: number;
  activity: 'running' | 'inactive';
  hasChildren: boolean;
}

/** Job output for detail view. */
export interface JobOutput {
  text: string;
  lossy?: boolean;
  chunks?: readonly unknown[];
}

/** Auth provider entry for login selector. */
export interface AuthProvider {
  value: string;
  label: string;
  description: string;
}

/** Authorization flow detail. */
export interface AuthorizationFlow {
  key: string;
  label: string;
  methods: readonly { id: string; label: string }[];
}

/** Generic choice set for pickers (sessions, directories, mode, permissions). */
export interface ChoiceSet {
  current?: string;
  options: { value: string; label: string; description?: string }[];
}

/** Model connection test result. */
export type ModelConnectionTestResult = { ok: true } | { ok: false; error: string };

/** Tool definition shape (minimal). */
export interface ToolDefinition {
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
  [key: string]: unknown;
}

export type { AdmittedPromptContentPart };
export type { CommandDescriptor };
export { SessionId };
export type { CommandId };
export type { SessionEvent };
export type { AskUserQuestionItem };
export type { AskUserQuestionAnswer };
export type { AskUserQuestionRequest };
export { AuthorizationDeclinedError };
export { activeAtToken };
export { dshCachePath };
export { SESSION_FORMAT_VERSION };

// dsh-user-approval
export type { ApprovalService };
export type { ApprovalPolicy };

// dsh-compaction
export type { CompactionEngine };
export type { CompactionAgentContext };
export type { ManualCompactAgentContext };
export type { CompactionResult };
export type { CompactionTrigger };
export type { ManualCompactionError };

// dsh-user-questions
export type { UserQuestionService };
export type { TimedUserQuestionResult };
export type { UserQuestionError };

// Phase 2: High Priority services
// dsh-mcp-manager
export type { McpServerManager };
export type { McpManagedServerView };
export type { McpServerRegistration };
export type { McpProbeOptions };
export type { McpProbeResult };
export type { ReconnectConfig };

// dsh-session-reference
export type { SessionReferenceResolver };
export type { SessionReferenceCandidate };
export type { SessionReferenceInput };
export type { PreparedReferencedMessage };
export type { SessionReferenceMentionCandidate };

// dsh-goal
export type { GoalService };
export type { GoalView };
export type { CreateGoalRequest };
export type { EditGoalRequest };
export type { GoalRef };
export type { GoalBlockReason };
export type { GoalProjection };
export type { GoalProjectionState };

// dsh-action-cards
export type { ActionCards };
export type { ActionCardId };
export type { ActionCardKind };
export type { ActionCardDecision };
export type { ActionCardView };
export type { ActionCardResult };
export type { ActionCardProposal };
export type { ActionCardVerb };

// dsh-session-telemetry
export type { SessionTelemetryBackend };
export type { SessionTelemetryRecord };
export type { SessionTelemetrySeverity };
export type { SessionTelemetrySharingStatus };

// dsh-plugin-manager
export type { PluginManager };
export type { PluginInfo };
export type { BundleInfo };
export type { BundleDetail };
export type { PluginSpecInspection };
export type { PluginVersionList };
export type { PluginUpdateResult };
export type { ChangeResult };
export type { InstallBundleOptions };
export type { UpdateBundleOptions };
export type { ListVersionsOptions };
export type { InspectOptions };
export type { PluginEntryId };
export type { PluginInstallRequestId };
export type { PluginInstallCancellation };

// dsh-token-meter
export type { TokenMeter };
export type { ContextPressureProjection };
export type { TokenMeasurement };
export type { TokenMeterConfig };

// dsh-fs
export type { FileSystem };
export type { FsTarget };
export type { FsInfo };
export type { FsWriteIntent };
export type { FsWriteOutcome };
export type { FsEditRequest };
export type { FsEditOutcome };
export type { FsDeleteOutcome };
export type { FsMoveOutcome };
export type { FsDirEntry };
export type { FsPathInfo };
export type { FsVersion };
export type { SandboxExecutionPolicy };
export type { PatchHunk };

// Phase 3: Medium Priority services
// dsh-lsp
export type { Lsp };
export type { LspProvider };
export type { LspQueryRequest };
export type { LspQueryResult };

// dsh-schedule
export type { ScheduleService };
export type { ScheduleCatalogEntry };
export type { ScheduleCreateRequest };
export type { ScheduleListRequest };
export type { ScheduleListResult };
export type { ScheduleViewRequest };
export type { ScheduleViewResult };
export type { ScheduleDeliveryHistoryRequest };
export type { ScheduleDeliveryHistoryResult };
export type { ScheduleRunRequest };
export type { ScheduleRunResult };
export type { ScheduleEditRequest };
export type { ScheduleEditResult };
export type { ScheduleDeleteInactiveResult };

// dsh-session-log-deepseek
export type { SessionLogDeepSeekService };
export type { SessionLogUploadExclusion };

// dsh-computer-use
export type { ComputerUseRegistry };
export type { ComputerUseProviderName };

// dsh-config-editor
export type { ConfigEditor };
export type { Entry };

// dsh-plugin-market
export type { PluginMarket };
export type { MarketIndexSummary };
export type { MarketQuery };
export type { MarketSearchResult };
export type { MarketListingEntry };
export type { PluginDetail };

// dsh-ptc-runtime
export type { PtcRuntime };
export type { PtcRunRequest };
export type { PtcRunSpec };
export type { PtcRunResult };

// Phase 4: Low/Optional services
// dsh-mcp-resources
export type { McpResourceRuntime };
export type { McpResourceProvider };
export type { McpResourceRequest };

// dsh-plugin-recommendations
export type { PluginRecommendations };
export type { RecommendationDetails };

// dsh-deepseek-account
export type { DeepSeekAccount };
export type { AccountView };
export type { AccountDetails };
export type { AccountClientMetadata };
export type { AccountNotification };
export type { AccountNotificationBatch };
export type { AccountNotificationEvent };
export type { AccountNotificationId };
export type { AccountUpdate };
export type { PlatformSession };
export type { SignInAttemptId };
export type { AccountUserId };

// dsh-office-kit
export type { OfficeKit };
export type { OfficeKitRequest };
export type { OfficeKitResult };
export type { OfficeConversionRequest };
export type { OfficeFileResult };
export type { OfficeImagesRequest };
export type { OfficeImagesResult };
export type { OfficeRecalculationRequest };
export type { RenderedDocumentBytes };
export type { OfficeKitGeneration };
export type { OfficeKitPriority };
export type { WorkspaceFileScope };
