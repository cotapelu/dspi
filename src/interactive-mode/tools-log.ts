import type { ToolOutput } from '../runtime-events.ts';
import type { TuiHost } from '../runtime/contract.ts';
import { BashExecutionComponent } from './bash-execution.ts';
import { safeText } from './theme.ts';
import type { ImageDisplaySettings, ToolResultOutput } from './tools-types.ts';
import { formatBytes, target } from './tools-helpers.ts';
import { ToolRow, type ToolEntry } from './tools-row.ts';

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
