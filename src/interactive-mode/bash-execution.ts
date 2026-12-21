/**
 * Component for displaying bash command execution with streaming output.
 * Ported from pi-coding-agent's BashExecutionComponent.
 */

import { Container, Spacer, Text } from '@earendil-works/pi-tui';
import { DEFAULT_MAX_BYTES, DEFAULT_MAX_LINES, truncateTail } from './utils/truncate.ts';
import { stripAnsi } from './utils/ansi.ts';
import { theme } from './theme.ts';
import { keyHint } from './keybinding-hints.ts';
import type { TuiHost } from '../runtime/contract.ts';
import { truncateToVisualLines } from './components/visual-truncate.ts';

// Preview line limit when not expanded (matches tool execution behavior)
const PREVIEW_LINES = 20;

export class BashExecutionComponent extends Container {
  public command: string;
  public outputLines: string[] = [];
  public status: 'running' | 'complete' | 'error' | 'cancelled' = 'running';
  public exitCode: number | undefined;
  public truncationResult: { truncated: boolean; path?: string } | undefined;
  public fullOutputPath: string | undefined;
  public expanded = false;
  public contentContainer: Container;
  /** `dim` marks `!!` commands, whose output is excluded from the model context. */
  public colorKey: string;
  public outputPad: number;

  constructor(command: string, ui: TuiHost, excludeFromContext = false, outputPad = 1) {
    super();
    this.command = command;
    this.colorKey = excludeFromContext ? 'dim' : 'bashMode';
    this.outputPad = outputPad;

    // Add spacer
    this.addChild(new Spacer(1));
    // Content container (holds dynamic content)
    this.contentContainer = new Container();
    this.addChild(this.contentContainer);
    this.updateDisplay();
  }

  /**
   * Set whether the output is expanded (shows full output) or collapsed (preview only).
   */
  setExpanded(expanded: boolean): void {
    this.expanded = expanded;
    this.updateDisplay();
  }

  setOutputPad(outputPad: number): void {
    this.outputPad = outputPad;
    this.updateDisplay();
  }

  /** Update the displayed command as tool-call arguments stream in. */
  updateArgs(args: Record<string, unknown>): void {
    if (args && typeof args.command === 'string') {
      this.command = args.command;
      this.updateDisplay();
    }
  }

  invalidate(): void {
    super.invalidate();
    this.updateDisplay();
  }

  appendOutput(chunk: string): void {
    // Strip ANSI codes and normalize line endings
    const clean = stripAnsi(chunk).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    // Append to output lines
    const newLines = clean.split('\n');
    if (this.outputLines.length > 0 && newLines.length > 0) {
      // Append first chunk to last line (incomplete line continuation)
      this.outputLines[this.outputLines.length - 1] += newLines[0];
      this.outputLines.push(...newLines.slice(1));
    } else {
      this.outputLines.push(...newLines);
    }
    this.updateDisplay();
  }

  setComplete(
    exitCode: number | undefined,
    cancelled: boolean,
    truncationResult: { truncated: boolean; path?: string } | undefined,
    fullOutputPath: string | undefined
  ): void {
    this.exitCode = exitCode;
    this.status = cancelled
      ? 'cancelled'
      : exitCode !== 0 && exitCode !== undefined && exitCode !== null
        ? 'error'
        : 'complete';
    this.truncationResult = truncationResult;
    this.fullOutputPath = fullOutputPath;
    this.updateDisplay();
  }

  updateDisplay(): void {
    const availableLines = getAvailableLines(this);
    this.contentContainer.clear();
    this.contentContainer.addChild(renderHeader(this));
    renderOutput(this, availableLines);
    renderStatus(this, availableLines);
  }

  /**
   * Get the raw output for creating BashExecutionMessage.
   */
  getOutput(): string {
    return this.outputLines.join('\n');
  }

  /**
   * Get the command that was executed.
   */
  getCommand(): string {
    return this.command;
  }
}

function getAvailableLines(component: BashExecutionComponent): string[] {
  const fullOutput = component.outputLines.join('\n');
  const contextTruncation = truncateTail(fullOutput, {
    maxLines: DEFAULT_MAX_LINES,
    maxBytes: DEFAULT_MAX_BYTES,
  });
  return contextTruncation.content ? contextTruncation.content.split('\n') : [];
}

function renderHeader(component: BashExecutionComponent): Text {
  const headerColor =
    component.status === 'running'
      ? component.colorKey
      : component.status === 'error'
        ? 'error'
        : component.status === 'cancelled'
          ? 'warning'
          : 'bashSuccess';
  return new Text(
    theme.fg(headerColor, theme.bold(`$ ${component.command}`)),
    component.outputPad,
    0
  );
}

function renderOutput(component: BashExecutionComponent, availableLines: string[]): void {
  if (availableLines.length === 0) return;
  const previewLogicalLines = availableLines.slice(-PREVIEW_LINES);
  if (component.expanded) {
    const displayText = availableLines.map((line) => theme.fg('muted', line)).join('\n');
    component.contentContainer.addChild(new Text(`\n${displayText}`, component.outputPad, 0));
  } else {
    const styledOutput = previewLogicalLines.map((line) => theme.fg('muted', line)).join('\n');
    const styledInput = `\n${styledOutput}`;
    let cachedWidth: number | undefined;
    let cachedLines: readonly string[] | undefined;
    component.contentContainer.addChild({
      render: (width: number) => {
        if (cachedLines === undefined || cachedWidth !== width) {
          const result = truncateToVisualLines(
            styledInput,
            PREVIEW_LINES,
            width,
            component.outputPad
          );
          cachedLines = result.visualLines;
          cachedWidth = width;
        }
        return cachedLines ?? [];
      },
      invalidate: () => {
        cachedWidth = undefined;
        cachedLines = undefined;
      },
    });
  }
}

function renderStatus(component: BashExecutionComponent, availableLines: string[]): void {
  if (component.status === 'running') return;
  const hiddenLineCount = Math.max(0, availableLines.length - PREVIEW_LINES);
  const statusParts: string[] = [];
  if (hiddenLineCount > 0) {
    if (component.expanded) {
      statusParts.push(
        `${theme.fg('muted', '(')}${keyHint('app.tools.expand', 'to collapse')}${theme.fg('muted', ')')}`
      );
    } else {
      statusParts.push(
        `${theme.fg('muted', `... ${hiddenLineCount} more lines (`)}${keyHint('app.tools.expand', 'to expand')}${theme.fg('muted', ')')}`
      );
    }
  }
  if (component.status === 'cancelled') {
    statusParts.push(theme.fg('warning', '(cancelled)'));
  } else if (component.status === 'error') {
    statusParts.push(theme.fg('error', `(exit ${component.exitCode})`));
  }
  const wasTruncated = component.truncationResult?.truncated ?? false;
  if (wasTruncated && component.fullOutputPath) {
    statusParts.push(
      theme.fg('warning', `Output truncated. Full output: ${component.fullOutputPath}`)
    );
  }
  if (statusParts.length > 0) {
    component.contentContainer.addChild(
      new Text(`\n${statusParts.join('\n')}`, component.outputPad, 0)
    );
  }
}
