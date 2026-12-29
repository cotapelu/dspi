import {
  truncateToWidth,
  type Component,
  type TuiMouseEvent,
  type TuiMouseEventResult,
} from '@earendil-works/pi-tui';
import { safeText, dim, success, error, fg } from './theme.ts';
import { toolDetails } from './detail.ts';
import { keyHint } from './keybinding-hints.ts';
import { BashExecutionComponent } from './bash-execution.ts';
import type { TuiHost } from '../runtime/contract.ts';
import type { ToolState, ToolMeta } from './tools-types.ts';
import {
  baseLabel,
  getStringArg,
  fileArg,
  readTarget,
  grepTarget,
  formatBytes,
} from './tools-helpers.ts';

/** Union type for tool entry rows - either a generic ToolRow or a BashExecutionComponent for bash tools */
export interface ToolEntry {
  row: ToolRow | BashExecutionComponent;
  label: string;
  callId: string;
  isBash: boolean;
  tui?: TuiHost;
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
    const m = metaObj as {
      totalLines?: number;
      offset?: number;
      lines?: Array<{ number: number; text: string }>;
      truncated?: boolean;
    };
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
    const m = metaObj as {
      operation?: 'create' | 'update';
      path?: string;
      before?: string | null;
      after?: string;
    };
    const op = m?.operation === 'create' ? 'CREATE' : 'UPDATE';
    let suffix = ` [${op}]`;
    if (typeof text === 'string') suffix += ` ${formatBytes(text.length)}`;
    return suffix;
  }

  /** The edit row's suffix: the mode, and the added/removed line counts. */
  private suffixForEdit(metaObj: unknown): string {
    const args = this.getParsedArgs();
    const m = metaObj as
      | { diffs?: { path?: string; oldText?: string | null; newText?: string }[] }
      | undefined;
    const count = m?.diffs && Array.isArray(m.diffs) ? m.diffs.length : 1;
    const mode = args?.replace_all === true ? 'all' : `1/${count}`;
    const added =
      m?.diffs?.reduce(
        (sum: number, d: { path?: string; oldText?: string | null; newText?: string }) =>
          sum + (d.newText?.split('\n').length || 0) - (d.oldText?.split('\n').length || 0),
        0
      ) || 0;
    const removed =
      m?.diffs?.reduce(
        (sum: number, d: { path?: string; oldText?: string | null; newText?: string }) =>
          sum + (d.oldText?.split('\n').length || 0) - (d.newText?.split('\n').length || 0),
        0
      ) || 0;
    let suffix = ` ${mode}`;
    if (added || removed) suffix += ` +${added}/-${removed}`;
    return suffix;
  }

  /** The grep row's suffix: match/file counts, the first preview, truncation. */
  private suffixForGrep(metaObj: unknown): string {
    const m = metaObj as
      | {
          items?: { path: string; lineNumber: number; line: string; lines?: string }[];
          truncated?: boolean;
        }
      | undefined;
    const matches = m?.items
      ? m.items.reduce(
          (sum: number, f: { path: string; lineNumber: number; line: string; lines?: string }) => {
            const lines: unknown = f.lines;
            return sum + (typeof lines === 'string' ? 1 : Array.isArray(lines) ? lines.length : 0);
          },
          0
        )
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
    const m = metaObj as { exitCode?: number } | undefined;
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
      glob: () => ` ${(metaObj as { matches?: string[] } | undefined)?.matches?.length || 0}`,
      find: () => ` ${(metaObj as { matches?: string[] } | undefined)?.matches?.length || 0}`,
      ls: () => {
        const m = metaObj as { dirs?: string[]; files?: string[] } | undefined;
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
