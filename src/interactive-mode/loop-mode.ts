import type { Runtime } from '../runtime/runtime.ts';
import type { TUI } from '@earendil-works/pi-tui';
import { theme, accent, dim } from './theme.ts';
import { keyHint } from './keybinding-hints.ts';
import { Container, Spacer, Text, matchesKey } from '@earendil-works/pi-tui';
import { DynamicBorder } from './components/index.ts';

export interface LoopLimit {
  maxIterations?: number;
  maxDurationMs?: number;
  stopOnError?: boolean;
  stopOnSuccess?: boolean;
}

export interface LoopModeState {
  enabled: boolean;
  limit: LoopLimit;
  iteration: number;
  startTime: number;
  lastAction: 'prompt' | 'compact' | 'reset' | 'none';
  running: boolean;
}

export class LoopMode {
  private state: LoopModeState = {
    enabled: false,
    limit: {},
    iteration: 0,
    startTime: 0,
    lastAction: 'none',
    running: false,
  };
  private runtime: Runtime;
  private tui: TUI;
  private loopTimer?: NodeJS.Timeout;
  private autoSubmitCallback?: () => void;

  constructor(runtime: Runtime, tui: TUI) {
    this.runtime = runtime;
    this.tui = tui;
  }

  get enabled(): boolean {
    return this.state.enabled;
  }

  get iteration(): number {
    return this.state.iteration;
  }

  get limit(): LoopLimit {
    return this.state.limit;
  }

  get running(): boolean {
    return this.state.running;
  }

  /** Enable loop mode with optional limits. */
  enable(limit: LoopLimit = {}): void {
    this.state = {
      enabled: true,
      limit,
      iteration: 0,
      startTime: Date.now(),
      lastAction: 'none',
      running: false,
    };
    this.scheduleNextIteration();
  }

  /** Disable loop mode. */
  disable(): void {
    this.clearTimer();
    this.state = {
      enabled: false,
      limit: {},
      iteration: 0,
      startTime: 0,
      lastAction: 'none',
      running: false,
    };
  }

  /** Toggle loop mode. */
  toggle(limit?: LoopLimit): void {
    if (this.state.enabled) {
      this.disable();
    } else {
      this.enable(limit);
    }
  }

  /** Set the limit for loop mode. */
  setLimit(limit: LoopLimit): void {
    this.state.limit = limit;
  }

  /** Start the auto-submit loop. */
  private scheduleNextIteration(): void {
    this.clearTimer();
    if (!this.state.enabled) return;

    // Check limits before scheduling
    if (this.isLimitReached()) {
      this.disable();
      return;
    }

    this.state.running = true;
    this.loopTimer = setTimeout(() => {
      if (this.state.enabled && !this.isLimitReached()) {
        this.autoSubmitCallback?.();
      }
    }, 1000); // Small delay to let the current turn complete
  }

  /** Check if any limit has been reached. */
  private isLimitReached(): boolean {
    const { limit, iteration, startTime } = this.state;

    if (limit.maxIterations && iteration >= limit.maxIterations) return true;
    if (limit.maxDurationMs && Date.now() - startTime >= limit.maxDurationMs) return true;

    return false;
  }

  /** Called when an iteration completes (turn finishes). */
  onIterationComplete(action: 'prompt' | 'compact' | 'reset' = 'prompt'): void {
    if (!this.state.enabled) return;

    this.state.iteration++;
    this.state.lastAction = action;
    this.state.running = false;

    // Check if we should stop based on action
    if (action === 'compact' && this.state.limit.stopOnError) {
      this.disable();
      return;
    }

    // Check limits after iteration
    if (this.isLimitReached()) {
      this.disable();
      return;
    }

    // Schedule next iteration
    this.scheduleNextIteration();
  }

  /** Called when an error occurs during a turn. */
  onError(): void {
    if (!this.state.enabled) return;

    if (this.state.limit.stopOnError) {
      this.disable();
    } else {
      // Continue with next iteration after error
      this.scheduleNextIteration();
    }
  }

  /** Set the auto-submit callback (called by the UI to submit the next prompt). */
  setAutoSubmitCallback(callback: () => void): void {
    this.autoSubmitCallback = callback;
  }

  /** Clear the loop timer. */
  private clearTimer(): void {
    if (this.loopTimer) {
      clearTimeout(this.loopTimer);
      this.loopTimer = undefined;
    }
    this.state.running = false;
  }

  /** Render loop mode status for the status bar. */
  renderStatus(): string {
    if (!this.state.enabled) return '';
    const iterInfo = this.state.limit.maxIterations
      ? ` (${this.state.iteration}/${this.state.limit.maxIterations})`
      : ` (${this.state.iteration})`;
    const running = this.state.running ? ' 🔄' : '';
    return `🔁 Loop${iterInfo}${running}`;
  }

  /** Show loop mode panel. */
  showLoopPanel(): void {
    const panel = new Container();
    panel.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
    panel.addChild(new Spacer(1));
    panel.addChild(new Text(accent('🔁 Loop Mode'), 1, 0));
    panel.addChild(new Spacer(1));
    panel.addChild(
      new Text(`Status: ${this.state.enabled ? accent('RUNNING') : dim('STOPPED')}`, 1, 0),
    );
    panel.addChild(new Spacer(1));

    if (this.state.limit.maxIterations) {
      panel.addChild(
        new Text(`Max Iterations: ${this.state.iteration}/${this.state.limit.maxIterations}`, 1, 0),
      );
    } else {
      panel.addChild(new Text(`Iterations: ${this.state.iteration}`, 1, 0));
    }

    if (this.state.limit.maxDurationMs) {
      const elapsed = Math.floor((Date.now() - this.state.startTime) / 1000);
      const maxDuration = Math.floor(this.state.limit.maxDurationMs / 1000);
      panel.addChild(new Text(`Time: ${elapsed}s / ${maxDuration}s`, 1, 0));
    }

    panel.addChild(new Spacer(1));
    panel.addChild(new Text(accent('Stop Conditions:'), 1, 0));
    panel.addChild(
      new Text(`${this.state.limit.stopOnError ? accent('✓') : dim('✗')} Stop on error`, 1, 0),
    );
    panel.addChild(
      new Text(`${this.state.limit.stopOnSuccess ? accent('✓') : dim('✗')} Stop on success`, 1, 0),
    );
    panel.addChild(
      new Text(`${this.state.limit.maxIterations ? accent('✓') : dim('✗')} Max iterations`, 1, 0),
    );
    panel.addChild(
      new Text(`${this.state.limit.maxDurationMs ? accent('✓') : dim('✗')} Max duration`, 1, 0),
    );

    panel.addChild(new Spacer(1));
    panel.addChild(
      new Text(
        dim(`${keyHint('tui.select.confirm', 'toggle')} · ${keyHint('tui.select.cancel', 'back')}`),
      ),
    );
    panel.addChild(new Spacer(1));
    panel.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));

    // Show panel logic would go here
  }

  /** Handle key input for loop mode panel. */
  handleInput(data: string): boolean {
    if (matchesKey(data, 'enter') || data === ' ') {
      this.toggle();
      return true;
    }
    if (matchesKey(data, 'escape')) {
      return true; // Let caller handle dismissal
    }
    return false;
  }

  /** Get a description of what loop mode does. */
  static getDescription(): string {
    return `Loop mode automatically continues the conversation after each turn,
submitting the next prompt or action until a stop condition is met.
Use it for long-running tasks that need multiple iterations.
Stop conditions: max iterations, max duration, error, or success.`;
  }
}
