import {
  truncateToWidth,
  type Component,
  type TuiMouseEvent,
  type TuiMouseEventResult,
} from '@earendil-works/pi-tui';
import { safeText, dim, success, error, fg } from './theme.ts';
import { toolDetails } from './detail.ts';
import { keyHint } from './keybinding-hints.ts';
import type { ToolOutput } from '../runtime-events.ts';
import { BashExecutionComponent } from './bash-execution.ts';
import type { TuiHost } from '../runtime/contract.ts';

/** Tool lifecycle state */
type ToolState = 'calling' | 'running' | 'success' | 'error' | 'truncated';

/** Union type for tool entry rows - either a generic ToolRow or a BashExecutionComponent for bash tools */
/** A tool call's settled output: the ToolOutput union's result/error variant. */
type ToolResultOutput = Extract<ToolOutput, { kind: 'result' | 'error' }>;

interface ToolEntry {
  row: ToolRow | BashExecutionComponent;
  label: string;
  callId: string;
  isBash: boolean;
  tui?: TuiHost;
}

/** Image display settings, threaded from uiSettings. */
export interface ImageDisplaySettings {
  showImages: boolean;
  blockImages: boolean;
  autoResizeImages: boolean;
  imageWidthCells: number;
}

function target(argumentsText: string): string {
  try {
    const args: unknown = JSON.parse(argumentsText);
    if (args && typeof args === 'object') {
      return findTargetKey(args);
    }
  } catch {
    /* Partial or non-JSON tool arguments have no target preview. */
  }
  return '';
}

function findTargetKey(args: unknown): string {
  for (const key of ['path', 'file_path', 'filePath', 'command', 'pattern', 'query', 'url']) {
    const value: unknown = Reflect.get(args as Record<string, unknown>, key);
    if (typeof value === 'string') return safeText(value).split('\n')[0].trim();
  }
  return '';
}

function baseLabel(summary: string) {
  const match = /^([·✓✗⚠⟳])\s+([\s\S]*)$/.exec(summary);
  const body = match?.[2] ?? summary;
  const suffixAt = body.indexOf(' — ');
  return suffixAt >= 0 ? body.slice(0, suffixAt) : body;
}

interface ToolArgs {
  file_path?: string;
  filePath?: string;
  path?: string;
  offset?: number | string;
  limit?: number | string;
  command?: string;
  pattern?: string;
  old_string?: string;
  new_string?: string;
  replace_all?: boolean;
  sandbox_permissions?: string;
  justification?: string;
  [key: string]: unknown;
}

/** Safely extract string value from ToolArgs */
function getStringArg(args: ToolArgs | undefined, key: string): string {
  if (!args) return '';
  const val = args[key];
  return typeof val === 'string' ? val : '';
}

function fileArg(args: ToolArgs | undefined): string {
  return (
    getStringArg(args, 'file_path') ||
    getStringArg(args, 'filePath') ||
    getStringArg(args, 'path') ||
    ''
  );
}

function readTarget(args: ToolArgs | undefined): string {
  const path = fileArg(args);
  const offset = getStringArg(args, 'offset') ? Number(getStringArg(args, 'offset')) : 1;
  const limit = getStringArg(args, 'limit') ? Number(getStringArg(args, 'limit')) : 0;
  if (path && limit > 0) return `${path}:${offset}-${offset + limit - 1}`;
  return path ? `${path}:${offset}-` : '';
}

function grepTarget(args: ToolArgs | undefined): string {
  const pattern = getStringArg(args, 'pattern');
  const path = getStringArg(args, 'path');
  return path ? `"${pattern}" ${path}` : `"${pattern}"`;
}

interface ReadMeta {
  totalLines?: number;
  offset?: number;
  lines?: Array<{ number: number; text: string }>;
  truncated?: boolean;
}

interface WriteMeta {
  operation?: 'create' | 'update';
  path?: string;
  before?: string | null;
  after?: string;
}

interface EditMeta {
  diffs?: DiffItem[];
}

interface GrepMeta {
  items?: GrepMatch[];
  truncated?: boolean;
}

/** One edit diff entry produced by the edit tool's meta. */
interface DiffItem {
  path?: string;
  oldText?: string | null;
  newText?: string;
}

/** One grep match entry produced by the grep tool's meta. */
interface GrepMatch {
  path: string;
  lineNumber: number;
  line: string;
  lines?: string;
}

interface GlobFindMeta {
  matches?: string[];
}

interface LsMeta {
  dirs?: string[];
  files?: string[];
}

interface BashMeta {
  exitCode?: number;
}

type ToolMeta =
  | ReadMeta
  | WriteMeta
  | EditMeta
  | GrepMeta
  | GlobFindMeta
  | LsMeta
  | BashMeta
  | Record<string, unknown>;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

export class ToolRow implements Component {
  private value: string;
  private label: string;
  private argumentsText?: string;
  private resultText?: string;
  private resultMeta?: unknown;
  private expanded = false;
  private revision = 0;
  private cachedWidth = -1;
  private cachedRevision = -1;
  private cachedLines?: string[];

  /** Tool lifecycle state */
  private state: ToolState = 'calling';
  /** Start time for running duration */
  private startTime = Date.now();

  // Cache fields for performance
  private cachedToolName: string | undefined;
  private cachedTarget: string | undefined;
  private cachedArgsKey: string | undefined;
  private parsedArgsCache: Record<string, unknown> | undefined;
  private cachedSuffix: string | undefined;
  private cachedSuffixKey: string | undefined;
  private cachedColoredIcon: string | undefined;
  private cachedIconState: ToolState | undefined;

  constructor(summary: string) {
    this.value = summary;
    this.label = baseLabel(summary);
  }
  get summary() {
    return this.value;
  }
  get isExpanded() {
    return this.expanded;
  }
  /** Raw call JSON, so an approval prompt can show what is about to run. */
  get callArguments() {
    return this.argumentsText;
  }
  /** Current tool state */
  get toolState(): ToolState {
    return this.state;
  }
  /** Mark tool as running (for long-running tools) */
  markRunning(): void {
    if (this.state === 'calling') {
      this.state = 'running';
      this.touch();
    }
  }
  private get hasDetails() {
    return (
      this.argumentsText !== undefined ||
      this.resultText !== undefined ||
      this.resultMeta !== undefined
    );
  }

  private touch() {
    this.revision++;
    this.cachedLines = undefined;
    this.cachedRevision = -1;
    this.cachedWidth = -1;
    this.invalidateCache();
  }

  private invalidateCache(): void {
    this.cachedToolName = undefined;
    this.cachedTarget = undefined;
    this.cachedArgsKey = undefined;
    this.parsedArgsCache = undefined;
    this.cachedSuffix = undefined;
    this.cachedSuffixKey = undefined;
    this.cachedColoredIcon = undefined;
    this.cachedIconState = undefined;
  }

  setSummary(summary: string) {
    if (summary === this.value) return;
    this.value = summary;
    this.touch();
  }
  /** Keep the raw call so the collapsed row can expand without re-reading the log. */
  setCall(argumentsText: string) {
    this.argumentsText = argumentsText;
    this.touch();
  }
  /** Update streaming tool call arguments. */
  updateArgs(args: Record<string, unknown>) {
    this.argumentsText = JSON.stringify(args, null, 2);
    this.touch();
  }
  private durationMs?: number;
  finish(
    status: 'ok' | 'error',
    text: string,
    reason?: string,
    meta?: unknown,
    durationMs?: number
  ) {
    this.resultText = text;
    this.resultMeta = meta;
    this.durationMs = durationMs;
    this.state = status === 'error' ? 'error' : 'success';

    // Detect truncation for read/grep tools
    const metaObj = meta as Record<string, unknown> | undefined;
    const truncated =
      metaObj?.truncated === true ||
      (metaObj &&
        typeof metaObj.totalLines === 'number' &&
        metaObj.lines &&
        Array.isArray(metaObj.lines) &&
        metaObj.lines.length < metaObj.totalLines);
    if (truncated && this.state !== 'error') {
      this.state = 'truncated';
    }

    this.setSummary(this.buildSummary(status, text, reason, meta));
    this.touch();
  }

  /** Build the summary line with rich suffix based on tool type and result */
  private buildSummary(
    status: 'ok' | 'error',
    text: string,
    reason?: string,
    meta?: unknown
  ): string {
    const statusIcon = this.getStatusIcon();
    const toolName = this.getToolName();
    const target = this.getTarget();
    const suffix = this.buildSuffix(status, text, reason, meta);
    const timing =
      this.durationMs !== undefined ? ` · ${this.durationMs.toLocaleString('en-US')}ms` : '';

    return `${statusIcon} ${toolName} ${target}${suffix}${timing}`;
  }

  /** Get status icon with color */
  private getStatusIcon(): string {
    switch (this.state) {
      case 'calling':
        return '⟳';
      case 'running':
        return '⟳';
      case 'success':
        return '✓';
      case 'truncated':
        return '⚠';
      case 'error':
        return '✗';
    }
  }

  /** Extract tool name from label (cached) */
  private getToolName(): string {
    if (this.cachedToolName) return this.cachedToolName;
    this.cachedToolName = this.label.split(' ')[0];
    return this.cachedToolName;
  }

  /** Extract target from label or arguments (cached) */
  /** The row's one-line target: what the call pointed at, in the tool's idiom. */
  private targetFor(toolName: string, args: Record<string, unknown>): string {
    switch (toolName) {
      case 'read':
        return readTarget(args);
      case 'write':
      case 'edit':
        return fileArg(args);
      case 'grep':
        return grepTarget(args);
      case 'glob':
        return getStringArg(args, 'pattern') || '';
      case 'find':
        return getStringArg(args, 'path')
          ? `${getStringArg(args, 'path')} ${getStringArg(args, 'pattern')}`
          : getStringArg(args, 'pattern') || '';
      case 'ls':
        return getStringArg(args, 'path') || '';
      case 'bash':
        return getStringArg(args, 'command') || '';
      default:
        return this.label;
    }
  }

  private getTarget(): string {
    const argsKey = this.argumentsText || '';
    if (this.cachedArgsKey === argsKey && this.cachedTarget !== undefined) {
      return this.cachedTarget;
    }
    this.cachedArgsKey = argsKey;

    const args = this.getParsedArgs();
    const target = args ? this.targetFor(this.getToolName(), args) : this.label;
    this.cachedTarget = target;
    return target;
  }

  /** Get parsed arguments (cached) */
  private getParsedArgs(): Record<string, unknown> | undefined {
    if (this.parsedArgsCache) return this.parsedArgsCache;
    if (!this.argumentsText) return undefined;
    try {
      this.parsedArgsCache = JSON.parse(this.argumentsText);
    } catch {
      this.parsedArgsCache = undefined;
    }
    return this.parsedArgsCache;
  }

  /** The read row's suffix: range, truncation, and byte size. */
  private suffixForRead(metaObj: unknown, text: string): string {
    const m = metaObj as ReadMeta;
    let suffix = '';
    if (
      m &&
      typeof m.totalLines === 'number' &&
      m.offset !== undefined &&
      m.lines &&
      Array.isArray(m.lines)
    ) {
      const end = m.offset + m.lines.length - 1;
      suffix += ` ${m.offset}-${end}/${m.totalLines}`;
    }
    const truncated =
      m?.truncated === true ||
      (m &&
        typeof m.totalLines === 'number' &&
        m.lines &&
        Array.isArray(m.lines) &&
        m.lines.length < m.totalLines);
    if (truncated) suffix += ` ${fg.warning('[trunc]')}`;
    if (typeof text === 'string' && text.length > 0) suffix += ` ${formatBytes(text.length)}`;
    return suffix;
  }

  /** The write row's suffix: create/update and byte size. */
  private suffixForWrite(metaObj: unknown, text: string): string {
    const m = metaObj as WriteMeta;
    const op = m?.operation === 'create' ? 'CREATE' : 'UPDATE';
    let suffix = ` [${op}]`;
    if (typeof text === 'string') suffix += ` ${formatBytes(text.length)}`;
    return suffix;
  }

  /** The edit row's suffix: the mode, and the added/removed line counts. */
  private suffixForEdit(metaObj: unknown): string {
    const args = this.getParsedArgs();
    const m = metaObj as EditMeta | undefined;
    const count = m?.diffs && Array.isArray(m.diffs) ? m.diffs.length : 1;
    const mode = args?.replace_all === true ? 'all' : `1/${count}`;
    const added =
      m?.diffs?.reduce(
        (sum: number, d: DiffItem) =>
          sum + (d.newText?.split('\n').length || 0) - (d.oldText?.split('\n').length || 0),
        0
      ) || 0;
    const removed =
      m?.diffs?.reduce(
        (sum: number, d: DiffItem) =>
          sum + (d.oldText?.split('\n').length || 0) - (d.newText?.split('\n').length || 0),
        0
      ) || 0;
    let suffix = ` ${mode}`;
    if (added || removed) suffix += ` +${added}/-${removed}`;
    return suffix;
  }

  /** The grep row's suffix: match/file counts, the first preview, truncation. */
  private suffixForGrep(metaObj: unknown): string {
    const m = metaObj as GrepMeta | undefined;
    const matches = m?.items
      ? m.items.reduce((sum: number, f: GrepMatch) => {
          const lines: unknown = f.lines;
          return sum + (typeof lines === 'string' ? 1 : Array.isArray(lines) ? lines.length : 0);
        }, 0)
      : 0;
    const files = m?.items?.length || 0;
    let suffix = ` ${matches}/${files}`;
    // First match preview
    if (m?.items?.[0]) {
      const first = m.items[0];
      const lineText = typeof first.lines === 'string' ? first.lines : first.lines?.[0];
      if (lineText) suffix += ` L${first.lineNumber}:${lineText.slice(0, 40)}`;
    }
    if (m?.truncated) suffix += ` ${fg.warning('[trunc]')}`;
    return suffix;
  }

  /** The bash row's suffix: exit code and the first output line. */
  private suffixForBash(metaObj: unknown, text: string): string {
    const m = metaObj as BashMeta | undefined;
    const exitCode = m?.exitCode ?? 0;
    let suffix = ` [${exitCode}]`;
    if (typeof text === 'string' && text.length > 0) {
      const firstLine = text.trim().split('\n')[0].slice(0, 50);
      suffix += ` L1:"${firstLine}"`;
    }
    return suffix;
  }

  private buildSuffix(
    status: 'ok' | 'error',
    text: string,
    reason?: string,
    meta?: unknown
  ): string {
    if (status === 'error') {
      const detail = reason || text || 'Tool failed';
      return ` [${this.getErrorCode(reason)}] "${safeText(detail).split('\n')[0]}"`;
    }
    try {
      return this.okSuffix(text, meta as ToolMeta | undefined);
    } catch {
      // Fallback: show first line of result
      if (text) {
        const firstLine = text.trim().split('\n')[0].slice(0, 50);
        return ` "${firstLine}"`;
      }
      return '';
    }
  }

  private okSuffix(text: string, metaObj: ToolMeta | undefined): string {
    const builders: Record<string, () => string> = {
      read: () => this.suffixForRead(metaObj, text),
      write: () => this.suffixForWrite(metaObj, text),
      edit: () => this.suffixForEdit(metaObj),
      grep: () => this.suffixForGrep(metaObj),
      glob: () => ` ${(metaObj as GlobFindMeta | undefined)?.matches?.length || 0}`,
      find: () => ` ${(metaObj as GlobFindMeta | undefined)?.matches?.length || 0}`,
      ls: () => {
        const m = metaObj as LsMeta | undefined;
        return ` ${m?.dirs?.length || 0}D/${m?.files?.length || 0}F`;
      },
      bash: () => this.suffixForBash(metaObj, text),
    };
    return builders[this.getToolName()]?.() ?? '';
  }

  private getErrorCode(reason?: string): string {
    if (!reason) return 'ERROR';
    const r = reason.toLowerCase();
    if (r.includes('enoent') || r.includes('not found')) return 'ENOENT';
    if (r.includes('permission')) return 'EACCES';
    if (r.includes('stale') || r.includes('version')) return 'STALE';
    if (r.includes('not_found') || r.includes('old_string')) return 'NOT_FOUND';
    if (r.includes('timeout')) return 'TIMEOUT';
    if (r.includes('permission') || r.includes('denied')) return 'DENIED';
    return 'ERROR';
  }

  /** Apply a partial/streaming result update without finalizing the row. */
  updateResult(text: string) {
    this.resultText = text;
    this.touch();
  }

  /** Mark tool as running (for long-running tools like bash) */
  setRunning(): void {
    if (this.state === 'calling') {
      this.state = 'running';
      this.touch();
    }
  }

  toggle() {
    if (!this.hasDetails) return false;
    this.expanded = !this.expanded;
    this.touch();
    return true;
  }

  /** Collapsed rows hint that details are one click away. */
  private hint() {
    return this.hasDetails ? ` ${keyHint('app.tools.expand', 'details')}` : '';
  }

  handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
    if (event.button !== 'left' || event.y !== 0 || !this.hasDetails) return undefined;
    if (event.type === 'press') return { handled: true, capture: true };
    if (event.type === 'click') {
      this.toggle();
      return { handled: true, render: true };
    }
    if (event.type === 'release') return { handled: true };
    return undefined;
  }

  invalidate() {
    this.cachedLines = undefined;
    this.cachedRevision = -1;
    this.cachedWidth = -1;
  }

  render(width: number): string[] {
    if (this.cachedLines && this.cachedWidth === width && this.cachedRevision === this.revision)
      return this.cachedLines;

    const toolName = this.getToolName();
    const target = this.getTarget();
    const suffix = this.buildCurrentSuffix();
    const elapsed =
      this.state === 'running' ? ` · ${((Date.now() - this.startTime) / 1000).toFixed(1)}s` : '';

    const rest = ` ${toolName} ${target}`;
    const suffixPart = suffix ? ` ${suffix}` : '';
    const elapsedPart = elapsed ? ` ${elapsed}` : '';
    const line = `  ${this.getColoredIcon()}${dim(`${rest}${suffixPart}${elapsedPart}`)}`;

    const lines = [truncateToWidth(line, Math.max(1, width))];

    if (this.expanded && this.hasDetails) {
      lines.push(
        ...toolDetails(this.argumentsText, this.resultText, this.resultMeta, Math.max(1, width))
      );
    }

    this.cachedWidth = width;
    this.cachedRevision = this.revision;
    this.cachedLines = lines;
    return lines;
  }

  private buildCurrentSuffix(): string {
    if (this.state === 'calling') return '';
    if (this.state === 'running') return '';
    if (!this.resultText && !this.resultMeta) return '';

    // Reuse the finish logic but without status icon
    const fakeStatus = this.state === 'error' ? 'error' : 'ok';
    const suffixKey = `${this.state}:${this.resultText}:${JSON.stringify(this.resultMeta)}`;
    if (this.cachedSuffixKey === suffixKey && this.cachedSuffix !== undefined) {
      return this.cachedSuffix;
    }
    this.cachedSuffixKey = suffixKey;
    this.cachedSuffix = this.buildSuffix(
      fakeStatus,
      this.resultText || '',
      undefined,
      this.resultMeta
    );
    return this.cachedSuffix;
  }

  private getColoredIcon(): string {
    if (this.cachedIconState === this.state && this.cachedColoredIcon !== undefined) {
      return this.cachedColoredIcon;
    }
    this.cachedIconState = this.state;
    switch (this.state) {
      case 'success':
        this.cachedColoredIcon = success('✓');
        break;
      case 'error':
        this.cachedColoredIcon = error('✗');
        break;
      case 'truncated':
        this.cachedColoredIcon = fg.warning('⚠');
        break;
      case 'running':
        this.cachedColoredIcon = fg.warning('⟳');
        break;
      case 'calling':
        this.cachedColoredIcon = fg.warning('⟳');
        break;
    }
    return this.cachedColoredIcon;
  }
}

export class ToolLog {
  readonly entries = new Map<string, ToolEntry>();
  /**
   * Reverse index `callId -> Map key`, kept in step with {@link entries}.
   *
   * `find`/`findAny` used to scan every pending entry, so an approval arriving
   * mid-tool-chain cost O(pending calls). Approval requests carry only a call
   * ID and call IDs are unique across the session and its children, so the
   * index answers directly. The first entry for a callId wins, matching the
   * old scan order (insertion order of {@link entries}).
   */
  private readonly byCallId = new Map<string, string>();
  /** Image display settings, set by the UI layer. */
  imageSettings: ImageDisplaySettings = {
    showImages: true,
    blockImages: false,
    autoResizeImages: true,
    imageWidthCells: 40,
  };
  /** Remember the map key an entry is filed under, for the reverse index. */
  private remember(key: string, entry: ToolEntry): void {
    if (!this.byCallId.has(entry.callId)) this.byCallId.set(entry.callId, key);
  }
  /**
   * Drop the reverse-index row for an entry leaving the pending set.
   *
   * The index holds one key per callId (the first filed), so a settled entry
   * must not leave the index pointing at itself. Call this *after* removing the
   * entry from {@link entries}; it then re-points the index at the next pending
   * entry for the same callId, or drops the row when none is left.
   */
  private forget(entry: ToolEntry): void {
    const key = this.byCallId.get(entry.callId);
    if (key === undefined) return;
    this.byCallId.delete(entry.callId);
    for (const [nextKey, next] of this.entries)
      if (next.callId === entry.callId) {
        this.byCallId.set(entry.callId, nextKey);
        return;
      }
  }
  /**
   * The pending call behind an approval prompt. Approval requests carry only a
   * call ID, and call IDs are unique across the session and its children, so a
   * scan by ID finds the row even when the request comes from a child agent.
   */
  find(callId: string | undefined): ToolRow | undefined {
    const entry = this.lookup(callId);
    return entry?.row instanceof ToolRow ? entry.row : undefined;
  }
  /** Like `find`, but also returns bash tool rows (BashExecutionComponent). */
  findAny(callId: string | undefined): ToolRow | BashExecutionComponent | undefined {
    return this.lookup(callId)?.row;
  }
  /** Indexed lookup shared by {@link find} and {@link findAny}. */
  private lookup(callId: string | undefined): ToolEntry | undefined {
    if (!callId) return undefined;
    const key = this.byCallId.get(callId);
    if (key !== undefined) return this.entries.get(key);
    // A callId probed before its entry was filed (nothing pending yet).
    for (const entry of this.entries.values()) if (entry.callId === callId) return entry;
    return undefined;
  }
  update(callId: string, text: string): ToolRow | undefined {
    const row = this.find(callId);
    row?.updateResult(text);
    return row;
  }

  /** The row a fresh tool call creates: bash gets its own execution card. */
  private createToolEntry(output: ToolOutput, tui?: TuiHost) {
    const preview = output.kind === 'tool' ? target(output.text) : '';
    const label =
      output.kind === 'tool' ? `${safeText(output.name)}${preview ? ` ${preview}` : ''}` : 'tool';
    const isBash = output.kind === 'tool' && output.name === 'bash';
    if (isBash && tui) {
      // Create BashExecutionComponent for bash tool calls
      const excludeFromContext = false; // Could be detected from arguments if needed
      const command = target(output.text); // extract command from JSON args
      return {
        row: new BashExecutionComponent(command, tui, excludeFromContext),
        callId: output.callId,
        label,
        isBash: true,
        tui,
      };
    }
    return {
      row: new ToolRow(`· ${label}`),
      callId: output.callId,
      label,
      isBash: false,
    };
  }

  /** A bash card settles with its captured output and real exit code. */
  private finishBashEntry(
    key: string,
    entry: ToolEntry & { row: BashExecutionComponent },
    output: ToolResultOutput
  ): void {
    // The bash tool's captured output arrives with the result; feed it to
    // the card before settling so the transcript shows what ran, not just
    // the exit code. Guard against empty output (no-op, like runBash).
    if (typeof output.text === 'string' && output.text.trim() !== '') {
      entry.row.appendOutput(output.text);
    }
    // Prefer the real exit code from tool metadata; fall back to a binary
    // ok/error when the tool did not report one.
    const meta = output.meta as { exitCode?: number } | undefined;
    const exitCode =
      typeof meta?.exitCode === 'number' ? meta.exitCode : output.kind === 'error' ? 1 : 0;
    entry.row.setComplete(exitCode, false, undefined, undefined);
    this.entries.delete(key);
    this.forget(entry);
  }

  /** The read_image row's result text, shaped by the image display settings. */
  private readImageResultText(entry: { label: string }, output: ToolResultOutput): string {
    let resultText = output.text;
    const isReadImage = entry.label.startsWith('read_image');
    if (!isReadImage || output.kind === 'error') return resultText;
    const meta = output.meta as
      | { width?: number; height?: number; bytes?: number; mediaType?: string }
      | undefined;
    if (this.imageSettings.blockImages) resultText = '[Image blocked]';
    else if (!this.imageSettings.showImages) resultText = '[Image hidden]';
    else if (meta?.width && meta?.height) {
      const bytes = meta.bytes ? ` · ${formatBytes(meta.bytes)}` : '';
      resultText = `Image ${meta.width}×${meta.height}${bytes}`;
    }
    return resultText;
  }

  record(output: ToolOutput, tui?: TuiHost): ToolRow | BashExecutionComponent | undefined {
    const key = JSON.stringify([output.sessionId, output.callId]);
    let entry = this.entries.get(key);
    const created = !entry;
    if (!entry) {
      entry = this.createToolEntry(output, tui);
      this.entries.set(key, entry);
      this.remember(key, entry);
    }
    if (output.kind === 'tool') {
      if (entry.row instanceof ToolRow) entry.row.setCall(output.text);
    } else if (entry.row instanceof BashExecutionComponent) {
      this.finishBashEntry(key, entry as ToolEntry & { row: BashExecutionComponent }, output);
    } else if (entry.row instanceof ToolRow) {
      entry.row.finish(
        output.kind === 'error' ? 'error' : 'ok',
        this.readImageResultText(entry, output),
        output.reason,
        output.meta,
        output.durationMs
      );
      this.entries.delete(key);
      this.forget(entry);
    }
    return created ? entry.row : undefined;
  }

  /** Update a bash tool's streaming output */
  updateBashOutput(callId: string, chunk: string): void {
    const entry = this.lookup(callId);
    if (entry?.isBash) (entry.row as BashExecutionComponent).appendOutput(chunk);
  }
}
