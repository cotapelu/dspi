# RUNTIME-NEED.md — Full Analysis: What `runtime.ts` Needs from DSH

**Generated**: 2026-12-07  
**Source**: Full scan of 110 DSH packages with Cordis service declarations in `node_modules/@deepseek-ai/` + complete reading of all 50+ files in `src/runtime/`  
**Scope**: Only packages with `declare module '@deepseek-ai/cordis'` (110 packages) — these are the only ones accessible via `ctx.XXX` from `runtime.ts`

---

## Executive Summary

| Category                                | Count        | Status                 |
| --------------------------------------- | ------------ | ---------------------- |
| Already wrapped in `runtime.ts`         | 22 services  | ✅ Done                |
| **Critical (must add)**                 | 3 packages   | 🔴 Blocking            |
| **High Priority**                       | 8 packages   | 🟠 Needed for full TUI |
| **Medium Priority**                     | 7 packages   | 🟡 Nice to have        |
| **Low/Optional**                        | 5 packages   | 🟢 Feature-specific    |
| Implementation detail (auto via parent) | ~30 packages | ⚪ No wrapper needed   |
| Client/UI/Host/Web/Experimental         | ~50 packages | ⚪ Not for TUI         |

---

## 1. Already Wrapped in `runtime.ts` (22 Services)

These are already accessible via `this.ctx.XXX` or `this.ctx.get('XXX')` in `src/runtime/runtime.ts`:

| #   | DSH Package                    | Cordis Key                   | Key Methods Wrapped                                                                                          | Runtime.ts Lines                     |
| --- | ------------------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| 1   | `dsh-session`                  | `ctx.sessions`               | `snapshotEvents`, `append`                                                                                   | 356-367, 1394                        |
| 2   | `dsh-working-directory`        | `ctx.workingDirectory`       | `ensure`, `set`                                                                                              | 426-427, 804-808                     |
| 3   | `dsh-commands`                 | `ctx.commands`               | `list`, `execute`                                                                                            | 1346, 1495-1504                      |
| 4   | `dsh-attachment`               | `ctx.attachments`            | `admitPromptContent`, `admitEncodedFile`, `readImage`                                                        | 1364, 1487                           |
| 5   | `dsh-session-projection`       | `ctx.sessionProjections`     | `snapshot` (contextPressure, tokenUsage)                                                                     | 394, 1298                            |
| 6   | `dsh-llm`                      | `ctx.llm`                    | `stream`, `resolveModelInfo`, `resolveCallConfig`, `listConfigurableProviders`                               | 369, 466, 498, 884, 1161, 1209, 1272 |
| 7   | `dsh-authorization`            | `ctx.authorization`          | `list`, `describe`, `begin`, `cancel`                                                                        | 810, 850, 1049, 1125                 |
| 8   | `dsh-credentials`              | `ctx.credentials`            | `resolve`, `describe`, `set`, `unset`, `readRecord`, `listRecords`                                           | 872-1141                             |
| 9   | `dsh-user-questions`           | `ctx.userQuestions`          | **Only via callback** `onUserQuestion`                                                                       | 267                                  |
| 10  | `dsh-session-title`            | `ctx.sessionTitle`           | `get`, `rename`                                                                                              | 549, 593, 605                        |
| 11  | `dsh-workspace`                | `ctx.workspaceRegistry`      | `archiveSession`, `unarchiveSession`, `pinSession`, `unpinSession`, `archivedSessionIds`, `pinnedSessionIds` | 474, 611-617                         |
| 12  | `dsh-jobs`                     | `ctx.jobs`                   | `list`, `kill`, `readAt`                                                                                     | 663, 685, 688                        |
| 13  | `dsh-file-reference`           | `ctx.fileReferences`         | `list`                                                                                                       | 701                                  |
| 14  | `dsh-skill`                    | `ctx.skills`                 | `list`                                                                                                       | 702                                  |
| 15  | `dsh-plan-mode`                | `ctx.planMode`               | `get`, `set`                                                                                                 | 777, 1294                            |
| 16  | `dsh-permission-presets`       | `ctx.permissionPresets`      | `catalog`, `current`, `set`, `resolve`, `optionOf`, `names`                                                  | 792, 1295-1297                       |
| 17  | `dsh-tools`                    | `ctx.tools`                  | `get` (tool definition)                                                                                      | 433                                  |
| 18  | `dsh-session-persistence`      | `ctx.sessionPersistence`     | `stat`                                                                                                       | 476, 596                             |
| 19  | `dsh-session-projection-cache` | `ctx.sessionProjectionCache` | `cachedSnapshot`, `cachedPredecessorTitle`                                                                   | 523, 531-532                         |
| 20  | `dsh-session-query`            | `ctx.sessionQuery`           | `listSessions`, `readTitleSnapshots`, `readSession`                                                          | 520, 541, 584                        |
| 21  | `dsh-subagent`                 | `ctx.subagents`              | `listDescendants`, `rootOf`                                                                                  | 293, 665                             |
| 22  | `dsh-shell`                    | `ctx.shell`                  | `resolve`, `execute`                                                                                         | 425-429                              |

**Also in `deferred.ts` `RUNTIME_SERVICE_NAMES`** (line 243-258):

```typescript
const RUNTIME_SERVICE_NAMES = [
  'agents',
  'workingDirectory',
  'commands',
  'attachments',
  'sessionProjections',
  'llm',
  'authorization',
  'credentials',
  'userQuestions',
  'sessionTitle',
  'workspaceRegistry',
  'jobs',
  'fileReferences',
  'skills',
] as const;
```

---

## 2. 🔴 CRITICAL — Must Add (3 Packages)

These are **core interaction loops** that TUI cannot function fully without. Currently `runtime.ts` only delegates via callbacks, not exposing direct API.

### 2.1 `dsh-user-approval` → `ctx.approval`

**Package**: `@deepseek-ai/dsh-user-approval`  
**Cordis Key**: `ctx.approval`  
**Service Class**: `ApprovalService`  
**Types**: `ApprovalService`, `ApprovalRequest`, `ApprovalOutcome`, `ApprovalPolicy`

**Methods to wrap**:

```typescript
// Request approval for a tool call
async request(req: ApprovalRequest): Promise<ApprovalOutcome>;

// Set session approval policy
setPolicy(agent: Agent, policy: ApprovalPolicy): void;

// Get current policy override for a session
overrideOf(session: Session): ApprovalPolicy | undefined;
```

**Types needed** (from `dsh-user-approval/lib/types/index.d.ts`):

```typescript
type ApprovalPolicy = 'ask' | 'never';
type ApprovalOutcome = 'allowed-once' | 'rejected' | 'cancelled' | 'unavailable';
interface ApprovalRequest {
  agent: Agent;
  toolName: string;
  reason?: string;
  callId?: ToolCallId;
  signal?: AbortSignal;
}
```

**Why critical**: Current `runtime.ts` only uses `callbacks.onApproval` callback. TUI cannot programmatically trigger approvals or change policy.

---

### 2.2 `dsh-compaction` → `ctx.compaction`

**Package**: `@deepseek-ai/dsh-compaction`  
**Cordis Key**: `ctx.compaction`  
**Service Class**: `CompactionEngine` (abstract)  
**Concrete implementations**: `dsh-compaction-basic`, `dsh-compaction-image-offload`, `dsh-compaction-tool-result-pruner`

**Methods to wrap**:

```typescript
// Automatic compaction check
async compactIfNeeded(
  agent: CompactionAgentContext,
  trigger: 'pressure' | 'context-overflow',
  signal: AbortSignal
): Promise<CompactionResult | null>;

// Explicit compaction request
async compactNow(
  agent: ManualCompactAgentContext,
  signal: AbortSignal,
  sourceCommandId?: CommandId
): Promise<CompactionResult | null>;

// Region-specific compaction
async compactRegion(
  start: SessionSeq,
  end: SessionSeq,
  agent: CompactionAgentContext,
  signal?: AbortSignal
): Promise<CompactionResult>;
```

**Types needed** (from `dsh-compaction/lib/types/index.d.ts`):

```typescript
type CompactionTrigger = 'pressure' | 'context-overflow';
type ManualCompactionErrorCode =
  | 'busy'
  | 'cancelled'
  | 'changed'
  | 'summary'
  | 'commit'
  | 'persistence';
interface CompactionAgentContext {
  session: Session;
  options: { provider?: string; model?: string };
}
interface ManualCompactAgentContext extends CompactionAgentContext {
  runMaintenance<T>(task: (signal: AbortSignal) => Promise<T>): Promise<T>;
}
interface CompactionResult {
  // summary, replaced range, token accounting
}
class ManualCompactionError extends Error {
  code: ManualCompactionErrorCode;
}
```

**Why critical**: TUI has no way to trigger compaction, show progress, or display summary. `/compact` command doesn't exist.

---

### 2.3 `dsh-user-questions` → `ctx.userQuestions`

**Package**: `@deepseek-ai/dsh-user-questions`  
**Cordis Key**: `ctx.userQuestions`  
**Service Class**: `UserQuestionService` extends `TypertRemoteService`

**Methods to wrap**:

```typescript
// Ask user question (tool-facing)
async ask(request: AskUserQuestionRequest): Promise<AskUserQuestionAnswer>;

// Answer a continued question
answer(agent: Agent, callId: ToolCallId, answer: AskUserQuestionAnswer): boolean;

// Attach timed wait stream
attachWait(agent: Agent, callId: ToolCallId, signal: AbortSignal): AsyncIterable<{ remainingMs: number }>;

// Foreground timed ask
async askTimed(
  request: AskUserQuestionRequest & { agent: Agent },
  callId: ToolCallId,
  timeoutMs: number
): Promise<TimedUserQuestionResult>;
```

**Types needed** (from `dsh-user-questions/lib/types/index.d.ts`):

```typescript
interface AskUserQuestionRequest extends AskUserQuestionRequestEvent { }
type AskUserQuestionAnswer = ...;
type TimedUserQuestionResult = AskUserQuestionAnswer | { pending: true; callId: ToolCallId };
class UserQuestionError extends HarnessError { }
```

**Why critical**: TUI only receives questions via callback `onUserQuestion`. Cannot programmatically ask questions or handle timed waits.

---

## 3. 🟠 HIGH PRIORITY — Needed for Full TUI (8 Packages)

### 3.1 `dsh-mcp-manager` → `ctx.mcpManager`

**Package**: `@deepseek-ai/dsh-mcp-manager`  
**Service**: `McpServerManager` extends `TypertRemoteService`

**Methods to wrap**:

```typescript
list(): McpManagedServerView[];
register(name: string, entry: McpServerRegistration): () => void;
watch(signal: AbortSignal): AsyncIterable<McpManagedServerView[]>;
restart(name: string): Promise<void>;
probe(name: string, options?: McpProbeOptions): Promise<McpProbeResult>;
probeFromClient(name: string, signal: AbortSignal): Promise<McpProbeResult>;
```

**Types**: `McpManagedServerEntry`, `McpManagedServerView`, `McpProbeOptions`, `McpProbeResult`, `ReconnectConfig`

---

### 3.2 `dsh-session-reference` → `ctx.sessionReferenceResolver`

**Package**: `@deepseek-ai/dsh-session-reference`  
**Service**: `SessionReferenceResolver` extends `TypertRemoteService`

**Methods to wrap**:

```typescript
listCandidates(
  agent: Agent,
  query?: string,
  limit?: number,
  signal?: AbortSignal
): Promise<SessionReferenceCandidate[]>;

prepare(
  agent: Agent,
  content: ContentBlock[],
  references: SessionReferenceInput[],
  route: Readonly<Pick<LlmCallConfig, 'provider' | 'model'>>,
  signal?: AbortSignal
): Promise<PreparedReferencedMessage>;

remoteExportCandidates(
  agent: Agent,
  query: string,
  signal: AbortSignal
): Promise<SessionReferenceMentionCandidate[]>;
```

**Types**: `SessionReferenceCandidate`, `SessionReferenceInput`, `PreparedReferencedMessage`, `SessionReferenceMentionCandidate`

---

### 3.3 `dsh-goal` → `ctx.goals`

**Package**: `@deepseek-ai/dsh-goal`  
**Service**: `GoalService` extends `TypertRemoteService`

**Methods to wrap**:

```typescript
get(agent: Agent): GoalView | undefined;
disarm(agent: Agent): GoalView | undefined;
create(agent: Agent, request: CreateGoalRequest): GoalView;
edit(agent: Agent, ref: GoalRef, request: EditGoalRequest): GoalView;
pause(agent: Agent, ref: GoalRef): GoalView;
resume(agent: Agent, ref: GoalRef): GoalView;
complete(agent: Agent, ref: GoalRef): GoalView;
block(agent: Agent, ref: GoalRef, reason: GoalBlockReason): GoalView;
clear(agent: Agent, ref: GoalRef): GoalRef;
```

**Types**: `GoalView`, `CreateGoalRequest`, `EditGoalRequest`, `GoalRef`, `GoalBlockReason`, `GoalProjection`, `GoalProjectionState`

---

### 3.4 `dsh-action-cards` → `ctx.actionCards`

**Package**: `@deepseek-ai/dsh-action-cards`  
**Service**: `ActionCards` extends `TypertRemoteService`

**Methods to wrap**:

```typescript
register<Details>(kind: ActionCardKind<Details>): () => void;
record(agent: Agent, decision: ActionCardDecision): void;
view(session: Session): ActionCardView;
act(
  agent: Agent,
  callId: ToolCallId,
  verb: string,
  payload?: Record<string, JsonValue>
): Promise<ActionCardResult>;
```

**Types**: `ActionCardKind<Details>`, `ActionCardDecision`, `ActionCardView`, `ActionCardResult`, `ActionCardProposal`, `ActionCardVerb`

---

### 3.5 `dsh-session-telemetry` → `ctx.sessionTelemetry`

**Package**: `@deepseek-ai/dsh-session-telemetry`  
**Service**: `SessionTelemetryBackend` (abstract) extends `Service` implements `SessionTelemetrySink`

**Methods to wrap**:

```typescript
emit(record: SessionTelemetryRecord): void;
flush?(): void;
shutdown(): Promise<void>;
```

**Also**: `SessionTelemetryCoordinator` for capture side, `SessionTelemetryRecord`, `SessionTelemetrySeverity`, `SessionTelemetrySharingStatus`

---

### 3.6 `dsh-plugin-manager` → `ctx.pluginManager`

**Package**: `@deepseek-ai/dsh-plugin-manager`  
**Service**: `PluginManager` extends `TypertRemoteService`

**Methods to wrap**:

```typescript
readBundleDetail(name: string, language: string, options?): Promise<BundleDetail>;
listVersionExemptions(): { exemptions: Record<string, string[]>; warnings: string[] };
setVersionExemption(packageVersion: string, runtimeVersion: string, enabled: boolean, acceptRisk?: boolean): Promise<ChangeResult>;
listPlugins(): Promise<PluginInfo[]>;
listBundles(): Promise<BundleInfo[]>;
inspect(spec: string, options?: InspectOptions, signal?: AbortSignal): Promise<PluginSpecInspection>;
listVersions(name: string, options?: ListVersionsOptions, signal?: AbortSignal): Promise<PluginVersionList>;
updateBundle(name: string, version: string, options?: UpdateBundleOptions): Promise<PluginUpdateResult>;
installBundle(spec: string, options?: InstallBundleOptions): Promise<ChangeResult>;
waitForInstall(requestId: PluginInstallRequestId): Promise<ChangeResult | null>;
cancelInstall(requestId: PluginInstallRequestId): Promise<PluginInstallCancellation>;
removeBundle(name: string): Promise<ChangeResult>;
setPluginEnabled(id: PluginEntryId, enabled: boolean): Promise<ChangeResult>;
setBundleEnabled(name: string, enabled: boolean): Promise<ChangeResult>;
```

---

### 3.7 `dsh-token-meter` → `ctx.tokenMeter`

**Package**: `@deepseek-ai/dsh-token-meter`  
**Service**: `TokenMeter` extends `Service`

**Methods to wrap**:

```typescript
contextPressure(session: Session): Pick<ContextPressureProjection, 'pressureTokens' | 'contextWindow'>;
measure(session: Session, requestHeader?: EpochHeader): TokenMeasurement;
estimateMessage(message: Message): number;
```

**Types**: `ContextPressureProjection`, `TokenMeasurement`, `TokenMeterConfig`

---

### 3.8 `dsh-fs` → `ctx.fs`

**Package**: `@deepseek-ai/dsh-fs`  
**Service**: `FileSystem` (abstract) extends `Service`

**Methods to wrap**:

```typescript
watch(target: FsTarget, changed: (error?: Error) => void, signal: AbortSignal): Promise<() => Promise<void>>;
resolve(path: string, opts?: { cwd?: string; signal?: AbortSignal }): Promise<FsTarget>;
processPath(target: FsTarget): string;
processPathFromHostPath(hostPath: string): string | undefined;
fileUrl(target: FsTarget): string;
contains(parent: FsTarget, child: FsTarget): boolean;
stat(target: FsTarget, signal?: AbortSignal): Promise<FsInfo | undefined>;
lstat(path: string, opts?: { cwd?: string }, signal?: AbortSignal): Promise<FsPathInfo | undefined>;
readText(target: FsTarget, signal?: AbortSignal): Promise<string>;
streamText(target: FsTarget, signal?: AbortSignal): Promise<AsyncIterable<string>>;
readBytes(target: FsTarget, signal: AbortSignal | undefined, maxBytes: number): Promise<Uint8Array>;
readByteRange(target: FsTarget, range: { offset: number; length: number }, signal?: AbortSignal): Promise<Uint8Array>;
listDir(target: FsTarget, signal?: AbortSignal): Promise<FsDirEntry[]>;
writeText(target: FsTarget, content: string, expected?: FsWriteIntent, signal?: AbortSignal, sandboxPolicy?: SandboxExecutionPolicy): Promise<FsWriteOutcome>;
editText(target: FsTarget, edit: FsEditRequest, expected?: { version: FsVersion }, signal?: AbortSignal, sandboxPolicy?: SandboxExecutionPolicy): Promise<FsEditOutcome>;
patchText(target: FsTarget, hunks: readonly PatchHunk[], expected?: { version: FsVersion }, signal?: AbortSignal, sandboxPolicy?: SandboxExecutionPolicy): Promise<FsEditOutcome>;
deleteFile(target: FsTarget, expected?: { version: FsVersion }, signal?: AbortSignal, sandboxPolicy?: SandboxExecutionPolicy): Promise<FsDeleteOutcome>;
moveFile(source: FsTarget, destination: FsTarget, options: { hunks?: readonly PatchHunk[]; expectedSource?: { version: FsVersion }; expectedDestination?: FsWriteIntent }, signal?: AbortSignal, sandboxPolicy?: SandboxExecutionPolicy): Promise<FsMoveOutcome>;
```

**Events**: `fs/write-intent`, `fs/edit-intent`, `fs/delete-intent`, `fs/observed`

---

## 4. 🟡 MEDIUM PRIORITY (7 Packages)

### 4.1 `dsh-lsp` → `ctx.lsp`

**Package**: `@deepseek-ai/dsh-lsp`  
**Service**: `Lsp` extends `Service` implements `LspService`

```typescript
registerProvider(provider: LspProvider): () => void;
query(request: LspQueryRequest, signal?: AbortSignal): Promise<LspQueryResult>;
```

---

### 4.2 `dsh-schedule` → `ctx.schedule`

**Package**: `@deepseek-ai/dsh-schedule`  
**Service**: `ScheduleService` extends `TypertRemoteService`

```typescript
deliveryLimits(): { readonly newSessionIntervalSeconds: number };
remoteCreate(request: ScheduleCreateRequest, signal?: AbortSignal): Promise<ScheduleCatalogEntry>;
create(request: ScheduleCreateRequest, actorSessionId?: SessionId, signal?: AbortSignal): Promise<ScheduleCatalogEntry>;
list(request?: ScheduleListRequest): Promise<ScheduleListResult>;
remoteList(request: ScheduleListRequest): Promise<ScheduleListResult>;
catalog(): Promise<ScheduleCatalogEntry[]>;
view(request: ScheduleViewRequest): Promise<ScheduleViewResult>;
history(request: ScheduleDeliveryHistoryRequest): Promise<ScheduleDeliveryHistoryResult>;
remoteHistory(request: ScheduleDeliveryHistoryRequest): Promise<ScheduleDeliveryHistoryResult>;
run(request: ScheduleRunRequest, signal?: AbortSignal): Promise<ScheduleRunResult>;
deleteInactive(): Promise<ScheduleDeleteInactiveResult>;
remoteEdit(request: ScheduleEditRequest, signal?: AbortSignal): Promise<ScheduleEditResult>;
edit(request: ScheduleEditRequest, actorSessionId?: SessionId, signal?: AbortSignal): Promise<ScheduleEditResult>;
```

---

### 4.3 `dsh-session-log-deepseek` → `ctx.sessionLogDeepSeek`

**Package**: `@deepseek-ai/dsh-session-log-deepseek`  
**Service**: `SessionLogDeepSeekService` extends `Service`

```typescript
registerExclusion(exclude: SessionLogUploadExclusion): () => Promise<void>;
```

---

### 4.4 `dsh-computer-use` → `ctx.computerUse`

**Package**: `@deepseek-ai/dsh-computer-use`  
**Service**: `ComputerUseRegistry` extends `Service`

```typescript
get providerName(): ComputerUseProviderName | undefined;
register(name: ComputerUseProviderName): () => Promise<void>;
```

---

### 4.5 `dsh-config-editor` → `ctx.configEditor`

**Package**: `@deepseek-ai/dsh-config-editor`  
**Service**: `ConfigEditor` extends `Service`

```typescript
get documentPath(): string;
entries(): Entry[];
configuration(): Array<{ entry: Entry; inherited: Record<string, unknown>; override: Record<string, unknown> }>;
edit(entry: Entry, change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>): Promise<void>;
```

---

### 4.5 `dsh-plugin-market` → `ctx.pluginMarket`

**Package**: `@deepseek-ai/dsh-plugin-market`  
**Service**: `PluginMarket` extends `TypertRemoteService`

```typescript
listIndexes(): MarketIndexSummary[];
setIndexes(urls: string[]): Promise<void>;
search(url: string, query: MarketQuery): Promise<MarketSearchResult>;
entry(url: string, name: string): Promise<MarketListingEntry | undefined>;
readEntryDetail(url: string, name: string, version: string, language: string, options?: { refresh?: boolean; npmFileSources?: NpmFileSource[] }): Promise<PluginDetail>;
```

---

### 4.6 `dsh-ptc-runtime` → `ctx.ptcRuntime`

**Package**: `@deepseek-ai/dsh-ptc-runtime`  
**Service**: `PtcRuntime` (abstract) extends `Service`

```typescript
readonly language: string;
readonly isolation: string;
readonly programFormat: PtcProgramFormat;
readonly retainsState: boolean;
release(owner: object): Promise<void>;
readonly executionInstructions: string;
readonly sandboxMode: SandboxMode | undefined;
readonly timeout: { defaultMs: number; maxMs: number } | undefined;
abstract resolve(request: PtcRunRequest): PtcRunSpec;
abstract run(spec: PtcRunSpec): Promise<PtcRunResult>;
```

---

## 5. 🟢 LOW / OPTIONAL (5 Packages)

| Package                      | Cordis Key                  | Only If Feature Needed                             |
| ---------------------------- | --------------------------- | -------------------------------------------------- |
| `dsh-mcp-resources`          | `ctx.mcpResources`          | MCP resource tools (list/read resources)           |
| `dsh-plugin-recommendations` | `ctx.pluginRecommendations` | Official plugin recommendation cards               |
| `dsh-deepseek-account`       | `ctx.deepseekAccount`       | DeepSeek account (profile, billing, notifications) |
| `dsh-office-kit`             | `ctx.officeKit`             | Office convert/render/recalculate                  |
| `dsh-session-reference`      | (already in High)           | Cross-session mentions                             |

---

## 6. ⚪ NO WRAPPER NEEDED (Implementation Details)

These are **auto-registered by DSH loader** and accessed via parent service:

| Package                                                                                                                                                                                                  | Accessed Via                                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `dsh-llm-deepseek`, `dsh-llm-deepseek-account`, `dsh-llm-deepseek-api-key`, `dsh-llm-pi-ai`, `dsh-llm-retry`                                                                                             | `ctx.llm`                                                                        |
| `dsh-session-persistence-jsonl`                                                                                                                                                                          | `ctx.sessionPersistence`                                                         |
| `dsh-session-query-sqlite`                                                                                                                                                                               | `ctx.sessionQuery`                                                               |
| `dsh-session-title-llm`, `dsh-session-title-first-prompt-llm`, `dsh-session-title-all-prompts-llm`                                                                                                       | `ctx.sessionTitle`                                                               |
| `dsh-session-stats`, `dsh-session-turn-outline`                                                                                                                                                          | `ctx.sessionProjections`                                                         |
| `dsh-skill-filesystem`, `dsh-skill-office`, `dsh-skill-badge`                                                                                                                                            | `ctx.skills`                                                                     |
| `dsh-file-reference-local`                                                                                                                                                                               | `ctx.fileReferences`                                                             |
| `dsh-attachment-local`                                                                                                                                                                                   | `ctx.attachments`                                                                |
| `dsh-credentials-local`                                                                                                                                                                                  | `ctx.credentials`                                                                |
| `dsh-subagent-fork-in-process`, `dsh-subagent-spawn-in-process`                                                                                                                                          | `ctx.subagents`                                                                  |
| `dsh-sandbox`, `dsh-sandbox-local`, `dsh-sandbox-policy`, `dsh-sandbox-windows-acl`                                                                                                                      | `ctx.shell`                                                                      |
| `dsh-shell-env`                                                                                                                                                                                          | `ctx.shell`                                                                      |
| `dsh-agent-default-model`, `dsh-agent-instructions`, `dsh-agent-loop`, `dsh-agent-preset`, `dsh-agent-preset-registry`, `dsh-agent-team`, `dsh-agent-tool-presentation`                                  | `ctx.agents`                                                                     |
| `dsh-compaction-basic`, `dsh-compaction-image-offload`, `dsh-compaction-tool-result-pruner`                                                                                                              | `ctx.compaction`                                                                 |
| `dsh-session-format-*`, `dsh-session-checkpoint-policy`, `dsh-session-log-*`, `dsh-session-reference`, `dsh-session-stats`, `dsh-session-telemetry-*`, `dsh-session-title-*`, `dsh-session-turn-outline` | `ctx.sessions`, `ctx.sessionQuery`, `ctx.sessionTitle`, `ctx.sessionProjections` |

---

## 7. ⚪ NOT FOR TUI (Do Not Wrap)

| Category          | Packages                                                    | Reason                     |
| ----------------- | ----------------------------------------------------------- | -------------------------- |
| Client UI         | `dsh-client-ui-*` (40+)                                     | Web UI components          |
| API Controllers   | `dsh-api-*`, `dsh-web-*`                                    | REST/GraphQL for web       |
| Host Services     | `dsh-host-*`, `dsh-web-*`                                   | Web server, static hosting |
| Experimental      | `dsh-experimental-*`                                        | Unstable                   |
| Adapters/Backends | `dsh-llm-*`, `dsh-session-persistence-jsonl`, `dsh-*-local` | Implementation detail      |
| Agent Internals   | `dsh-agent-loop`, `dsh-agent-*`                             | Via `ctx.agents`           |

---

## 8. Special: OFM Providers (Custom Free Model Providers)

The `src/runtime/custom-providers/` directory contains **three free model providers** that are already integrated in `runtime.ts`:

### 8.1 OFM-Kilo (`ofm-kilo`)

- **Route**: `ofm-kilo/<model>`
- **Endpoint**: `https://api.kilo.ai/api/gateway`
- **Auth**: `OFM_KILO_API_KEY` env var (keyless free pool)
- **Models**: Kilo free pool (Nemotron, Beam, etc.)
- **Integration**: `kiloRoutes()` in `pluginPatch()` → `llm-pi-ai` config

### 8.2 OFM-OpenCode (`ofm-opencode`)

- **Route**: `ofm-opencode/<model>`
- **Endpoint**: `https://opencode.ai/inference/openai/v1` (free tier)
- **Auth**: Client fingerprint only (no API key)
- **Models**: Seaglass, Tidepool, Hy4, DeepSeek V4.1, Nemotron, etc.
- **Integration**: `ofmOpenencodeRoutes()` in `pluginPatch()` → `llm-pi-ai` config
- **Bridge**: `opencode-bridge.ts` - local OpenAI-compatible shim on port 47183

### 8.3 OFM-Kilo-Free (`ofm-kilo`)

- **Route**: `ofm-kilo/<model>`
- **Endpoint**: `https://api.kilo.ai/api/gateway` (free pool)
- **Auth**: None (keyless)
- **Models**: Scaledown, Baidu, LiquidAI, Particle, NVIDIA Nemotron, etc.
- **Integration**: `ofmKiloRoutes()` in `pluginPatch()` → `llm-pi-ai` config

### 8.4 Token Saver (RTK)

**Package**: `src/runtime/custom-providers/ofm-provider/token-saver/`

- **14 filters**: `git-diff`, `git-status`, `git-log`, `grep`, `find`, `ls`, `tree`, `dedup-log`, `smart-truncate`, `read-numbered`, `search-list`, `build-output`, `git-diff`, `git-status`
- **Integration**: `compressRequest()` called on every outgoing request
- **Config**: `saver.json` (`rtk`, `caveman`, `ponytail` settings)
- **Chain System**: Fallback chains (`fallback`, `round-robin`, `smart`, `usage`, `pace`) with rotation logic

---

## 8. Implementation Checklist for `runtime.ts`

### Add to `RUNTIME_SERVICE_NAMES` (in `deferred.ts`):

```typescript
const RUNTIME_SERVICE_NAMES = [
  // ... existing 14 ...
  'approval', // dsh-user-approval
  'compaction', // dsh-compaction
  'userQuestions', // dsh-user-questions
  'mcpManager', // dsh-mcp-manager
  'sessionReference', // dsh-session-reference
  'goals', // dsh-goal
  'actionCards', // dsh-action-cards
  'sessionTelemetry', // dsh-session-telemetry
  'pluginManager', // dsh-plugin-manager
  'tokenMeter', // dsh-token-meter
  'fs', // dsh-fs
  'lsp', // dsh-lsp
  'schedule', // dsh-schedule
  'sessionLogDeepSeek', // dsh-session-log-deepseek
  'computerUse', // dsh-computer-use
  'configEditor', // dsh-config-editor
  'pluginMarket', // dsh-plugin-market
  'ptcRuntime', // dsh-ptc-runtime
] as const;
```

### Add getters to `Runtime` class:

```typescript
// Critical
get approval(): ApprovalService { return this.ctx.approval; }
get compaction(): CompactionEngine { return this.ctx.compaction; }
get userQuestions(): UserQuestionService { return this.ctx.userQuestions; }

// High Priority
get mcpManager(): McpServerManager { return this.ctx.mcpManager; }
get sessionReference(): SessionReferenceResolver { return this.ctx.sessionReferenceResolver; }
get goals(): GoalService { return this.ctx.goals; }
get actionCards(): ActionCards { return this.ctx.actionCards; }
get sessionTelemetry(): SessionTelemetryBackend { return this.ctx.sessionTelemetry; }
get pluginManager(): PluginManager { return this.ctx.pluginManager; }
get tokenMeter(): TokenMeter { return this.ctx.tokenMeter; }
get fs(): FileSystem { return this.ctx.fs; }

// Medium
get lsp(): Lsp { return this.ctx.lsp; }
get schedule(): ScheduleService { return this.ctx.schedule; }
get sessionLogDeepSeek(): SessionLogDeepSeekService { return this.ctx.sessionLogDeepSeek; }
get computerUse(): ComputerUseRegistry { return this.ctx.computerUse; }
get configEditor(): ConfigEditor { return this.ctx.configEditor; }
get pluginMarket(): PluginMarket { return this.ctx.pluginMarket; }
get ptcRuntime(): PtcRuntime { return this.ctx.ptcRuntime; }
```

### Add wrapper methods (examples):

```typescript
// Approval
async requestApproval(req: ApprovalRequest): Promise<ApprovalOutcome> {
  return this.approval.request(req);
}
setApprovalPolicy(policy: ApprovalPolicy): void {
  this.approval.setPolicy(this.agent, policy);
}

// Compaction
async compactIfNeeded(trigger: 'pressure' | 'context-overflow', signal: AbortSignal): Promise<CompactionResult | null> {
  return this.compaction.compactIfNeeded(this.agent, trigger, signal);
}
async compactNow(signal: AbortSignal, sourceCommandId?: CommandId): Promise<CompactionResult | null> {
  return this.compaction.compactNow(this.agent, signal, sourceCommandId);
}

// User Questions
async askUserQuestion(request: AskUserQuestionRequest): Promise<AskUserQuestionAnswer> {
  return this.userQuestions.ask(request);
}
```

---

## 9. Type Imports Needed

Add to `runtime.ts` imports:

```typescript
import type {
  ApprovalService, ApprovalRequest, ApprovalOutcome, ApprovalPolicy,
  CompactionEngine, CompactionAgentContext, ManualCompactAgentContext, CompactionResult, CompactionTrigger,
  UserQuestionService, AskUserQuestionRequest, AskUserQuestionAnswer, TimedUserQuestionResult,
  McpServerManager, McpManagedServerView, McpServerRegistration, McpProbeOptions, McpProbeResult,
  SessionReferenceResolver, SessionReferenceCandidate, SessionReferenceInput, PreparedReferencedMessage,
  GoalService, GoalView, CreateGoalRequest, EditGoalRequest, GoalRef, GoalBlockReason,
  ActionCards, ActionCardKind, ActionCardDecision, ActionCardView, ActionCardResult,
  SessionTelemetryBackend, SessionTelemetryRecord, SessionTelemetrySeverity,
  PluginManager, PluginInfo, BundleInfo, PluginSpecInspection, PluginVersionList, PluginUpdateResult, ChangeResult,
  TokenMeter, ContextPressureProjection, TokenMeasurement,
  FileSystem, FsTarget, FsInfo, FsWriteIntent, FsWriteOutcome, FsEditRequest, FsEditOutcome, FsDeleteOutcome, FsMoveOutcome, FsDirEntry, FsPathInfo, FsWriteIntent, FsVersion,
  Lsp, LspProvider, LspQueryRequest, LspQueryResult,
  ScheduleService, ScheduleCatalogEntry, ScheduleCreateRequest, ScheduleListRequest, ScheduleListResult, ScheduleViewRequest, ScheduleViewResult, ScheduleDeliveryHistoryRequest, ScheduleDeliveryHistoryResult, ScheduleRunRequest, ScheduleRunResult, ScheduleEditRequest, ScheduleEditResult, ScheduleDeleteInactiveResult,
  SessionLogDeepSeekService, SessionLogUploadExclusion,
  ComputerUseRegistry, ComputerUseProviderName,
  ConfigEditor, Entry,
  PluginMarket, MarketIndexSummary, MarketQuery, MarketSearchResult, MarketListingEntry, PluginDetail,
  PtcRuntime, PtcRunRequest, PtcRunSpec, PtcRunResult,
} from their respective packages;
```

---

## 10. Summary

| Phase                  | Packages | Est. Effort   |
| ---------------------- | -------- | ------------- |
| **Phase 1 (Critical)** | 3        | 1-2 weeks     |
| **Phase 2 (High)**     | 8        | 2-3 weeks     |
| **Phase 3 (Medium)**   | 7        | 2-3 weeks     |
| **Phase 4 (Low)**      | 5        | As needed     |
| **Total new services** | **23**   | **5-8 weeks** |

**Current `runtime.ts`**: 1656 lines, wraps 22 services  
**Target `runtime.ts`**: ~2500+ lines, wraps 45 services

---

_End of RUNTIME-NEED.md_  
_Generated by full analysis of 110 DSH Cordis service packages + complete reading of all 50+ files in `src/runtime/` including custom OFM providers and token saver_
