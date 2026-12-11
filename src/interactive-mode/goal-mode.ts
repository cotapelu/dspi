import type { Runtime } from '../runtime/runtime.ts';
import type { TUI } from '@earendil-works/pi-tui';
import { theme, accent, dim, safeText } from './theme.ts';
import { keyHint } from './keybinding-hints.ts';
import { Container, Spacer, Text, matchesKey } from '@earendil-works/pi-tui';
import { DynamicBorder } from './components/index.ts';

export interface Goal {
  id: string;
  title: string;
  description: string;
  status: 'active' | 'paused' | 'completed' | 'blocked';
  createdAt: number;
  updatedAt: number;
  maxRounds?: number;
  currentRound: number;
}

export interface GoalModeState {
  enabled: boolean;
  paused: boolean;
  goal?: Goal;
  mode: 'active' | 'paused' | 'exiting';
}

export class GoalMode {
  private state: GoalModeState = {
    enabled: false,
    paused: false,
    mode: 'exiting',
  };
  private runtime: Runtime;
  private tui: TUI;
  private continuationCallback?: () => void;
  private sessionEventUnsubscribe?: () => void;

  constructor(runtime: Runtime, tui: TUI) {
    this.runtime = runtime;
    this.tui = tui;
  }

  get enabled(): boolean {
    return this.state.enabled;
  }

  get paused(): boolean {
    return this.state.paused;
  }

  get currentGoal(): Goal | undefined {
    return this.state.goal;
  }

  /** Create a new goal and enter goal mode. */
  async create(title: string, description: string, maxRounds?: number): Promise<Goal> {
    const goal: Goal = {
      id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      title,
      description,
      status: 'active',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      maxRounds,
      currentRound: 0,
    };

    this.state = {
      enabled: true,
      paused: false,
      goal,
      mode: 'active',
    };

    this.scheduleGoalContinuation();
    return goal;
  }

  /** Pause the current goal. */
  pause(): void {
    if (!this.state.goal) return;
    this.state.paused = true;
    this.state.mode = 'paused';
    this.clearContinuation();
  }

  /** Resume a paused goal. */
  resume(): void {
    if (!this.state.goal || !this.state.paused) return;
    this.state.paused = false;
    this.state.mode = 'active';
    this.scheduleGoalContinuation();
  }

  /** Mark the current goal as completed. */
  complete(): void {
    if (!this.state.goal) return;
    this.state.goal.status = 'completed';
    this.state.goal.updatedAt = Date.now();
    this.disable();
  }

  /** Block the current goal with a reason. */
  block(_reason: string): void {
    if (!this.state.goal) return;
    this.state.goal.status = 'blocked';
    this.state.goal.updatedAt = Date.now();
    // Store block reason in description or separate field
    this.disable();
  }

  /** Clear the current goal. */
  clear(): void {
    if (!this.state.goal) return;
    this.state.goal = undefined;
    this.disable();
  }

  /** Enable goal mode with an existing goal. */
  enable(goal: Goal): void {
    this.state = {
      enabled: true,
      paused: false,
      goal,
      mode: 'active',
    };
    this.scheduleGoalContinuation();
  }

  /** Disable goal mode. */
  disable(): void {
    this.clearContinuation();
    this.state = {
      enabled: false,
      paused: false,
      mode: 'exiting',
    };
  }

  /** Schedule the next goal continuation after a turn completes.
   * Uses idle session event monitoring to detect when the agent becomes idle. */
  private scheduleGoalContinuation(): void {
    this.clearContinuation();
    if (!this.state.enabled || this.state.paused) return;

    this.continuationCallback = () => {
      if (!this.state.enabled || this.state.paused || !this.state.goal) return;

      this.state.goal.currentRound++;
      this.state.goal.updatedAt = Date.now();

      // Check if max rounds reached
      if (this.state.goal.maxRounds && this.state.goal.currentRound >= this.state.goal.maxRounds) {
        this.complete();
        return;
      }

      // Re-schedule for next idle
      this.scheduleGoalContinuation();
    };

    // Subscribe to session events to detect when agent becomes idle
    this.sessionEventUnsubscribe = this.runtime.onSessionEvent((event) => {
      // Trigger continuation when a turn ends and we're not already running
      if (event.type === 'turn/end' && this.continuationCallback) {
        this.continuationCallback();
      }
    });
  }

  /** Cancel any scheduled continuation and unsubscribe from session events. */
  private clearContinuation(): void {
    this.sessionEventUnsubscribe?.();
    this.sessionEventUnsubscribe = undefined;
    this.continuationCallback = undefined;
  }

  /** Render goal status for the status bar. */
  renderStatus(): string {
    if (!this.state.enabled || !this.state.goal) return '';
    const status = this.state.paused ? 'paused' : this.state.goal.status;
    const rounds = this.state.goal.maxRounds
      ? ` (${this.state.goal.currentRound}/${this.state.goal.maxRounds})`
      : '';
    return `🎯 Goal: ${this.state.goal.title} [${status}]${rounds}`;
  }

  /** Show goal details panel. */
  showGoalPanel(): void {
    if (!this.state.goal) return;

    const panel = new Container();
    panel.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
    panel.addChild(new Spacer(1));
    panel.addChild(new Text(accent('🎯 Goal Mode'), 1, 0));
    panel.addChild(new Spacer(1));
    panel.addChild(new Text(`${accent('Title:')} ${safeText(this.state.goal.title)}`, 1, 0));
    panel.addChild(
      new Text(
        `${accent('Status:')} ${this.state.paused ? 'paused' : this.state.goal.status}`,
        1,
        0,
      ),
    );
    if (this.state.goal.maxRounds) {
      panel.addChild(
        new Text(
          `${accent('Rounds:')} ${this.state.goal.currentRound}/${this.state.goal.maxRounds}`,
          1,
          0,
        ),
      );
    }
    panel.addChild(
      new Text(`${accent('Description:')} ${safeText(this.state.goal.description)}`, 1, 0),
    );
    panel.addChild(new Spacer(1));
    panel.addChild(
      new Text(
        dim(
          `${keyHint('tui.select.confirm', 'resume/pause')} · ${keyHint('tui.select.cancel', 'back')}`,
        ),
      ),
    );
    panel.addChild(new Spacer(1));
    panel.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));

    // Show panel logic would go here
  }

  /** Handle key input for goal panel. */
  handleInput(data: string): boolean {
    if (!this.state.enabled) return false;

    if (matchesKey(data, 'enter') || data === ' ') {
      if (this.state.paused) {
        this.resume();
      } else {
        this.pause();
      }
      return true;
    }
    if (matchesKey(data, 'escape')) {
      return true; // Let caller handle dismissal
    }
    return false;
  }
}
