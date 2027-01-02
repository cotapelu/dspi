/**
 * Status Indicator Container
 *
 * Manages transitions between working/retry/compaction/idle status indicators.
 * Ported from pi-coding-agent's status handling in interactive-mode.ts.
 */

import { Container } from '@earendil-works/pi-tui';
import type { TuiHost } from '../../runtime/contract.ts';
import {
  WorkingStatusIndicator,
  RetryStatusIndicator,
  CompactionStatusIndicator,
  IdleStatus,
} from './status-indicator.ts';

// Constants for magic numbers
const DEFAULT_RETRY_DELAY_MS = 1000;
const DEFAULT_MAX_ATTEMPTS = 3;

export interface StatusOptions {
  message?: string;
  retryCount?: number;
  /** Attempt ceiling shown in the retry label; DSH's policy supplies it. */
  maxAttempts?: number;
  delayMs?: number;
  reason?: 'manual' | 'overflow';
}

export class StatusIndicatorContainer extends Container {
  private tui: TuiHost;
  private currentIndicator:
    | WorkingStatusIndicator
    | RetryStatusIndicator
    | CompactionStatusIndicator
    | IdleStatus
    | null = null;
  private currentKind: string | null = null;
  /** Label of a live `working` indicator, so a repeat call is a no-op. */
  private currentMessage: string | undefined;

  constructor(tui: TuiHost) {
    super();
    this.tui = tui;
  }

  show(kind: 'working' | 'retry' | 'compaction' | 'idle', options: StatusOptions = {}): void {
    // Re-asserting `working` is the one state that repeats on every streamed
    // event: rebuilding the indicator restarts its spinner, so a turn that
    // calls "working" per delta flickers. The label is the only thing that
    // changes, and `setMessage` keeps the animation alive. Other kinds build
    // fresh indicators, because their options (reason, attempts) mean the old
    // component is not reusable by relabelling alone.
    const message = options.message ?? 'Working';
    if (kind === 'working' && this.currentKind === 'working' && this.currentMessage === message)
      return;
    this.currentMessage = kind === 'working' ? message : undefined;
    // Dispose of current indicator
    if (this.currentIndicator) {
      this.currentIndicator.dispose();
      this.removeChild(this.currentIndicator);
      this.currentIndicator = null;
    }

    // Create new indicator
    this.currentIndicator = buildIndicator(this.tui, kind, options);

    this.currentKind = kind;
    this.addChild(this.currentIndicator);
    this.tui.requestRender();
  }

  getCurrentKind(): string | null {
    return this.currentKind;
  }

  override invalidate(): void {
    if (this.currentIndicator) {
      this.currentIndicator.invalidate();
    }
  }
}

function buildIndicator(
  tui: TuiHost,
  kind: 'working' | 'retry' | 'compaction' | 'idle',
  options: StatusOptions
): WorkingStatusIndicator | RetryStatusIndicator | CompactionStatusIndicator | IdleStatus {
  switch (kind) {
    case 'working':
      return new WorkingStatusIndicator(tui, options.message ?? 'Working', undefined);
    case 'retry':
      return new RetryStatusIndicator(
        tui,
        options.retryCount ?? 1,
        options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
        options.delayMs ?? DEFAULT_RETRY_DELAY_MS
      );
    case 'compaction':
      return new CompactionStatusIndicator(tui, options.reason ?? 'manual');
    case 'idle':
      return new IdleStatus(options.message ?? 'Ready');
  }
}
