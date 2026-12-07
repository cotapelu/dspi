import type { Runtime } from '../runtime/runtime.ts';
import type { TUI } from '@earendil-works/pi-tui';
import { theme, accent, dim } from './theme.ts';
import { keyHint } from './keybinding-hints.ts';
import { Container, Spacer, Text, matchesKey } from '@earendil-works/pi-tui';
import { DynamicBorder } from './components/index.ts';

export interface VibeModeState {
  enabled: boolean;
  vibeToolsActive: boolean;
  subagentCount: number;
}

export class VibeMode {
  private state: VibeModeState = {
    enabled: false,
    vibeToolsActive: false,
    subagentCount: 0,
  };
  private runtime: Runtime;
  private tui: TUI;

  constructor(runtime: Runtime, tui: TUI) {
    this.runtime = runtime;
    this.tui = tui;
  }

  get enabled(): boolean {
    return this.state.enabled;
  }

  get vibeToolsActive(): boolean {
    return this.state.vibeToolsActive;
  }

  get subagentCount(): number {
    return this.state.subagentCount;
  }

  /** Toggle vibe mode on/off. */
  toggle(): boolean {
    this.state.enabled = !this.state.enabled;
    if (this.state.enabled) {
      this.activateVibeTools();
    } else {
      this.deactivateVibeTools();
    }
    return this.state.enabled;
  }

  /** Enable vibe mode. */
  enable(): void {
    if (this.state.enabled) return;
    this.state.enabled = true;
    this.activateVibeTools();
  }

  /** Disable vibe mode. */
  disable(): void {
    if (!this.state.enabled) return;
    this.state.enabled = false;
    this.deactivateVibeTools();
  }

  /** Activate vibe-specific tools. */
  private activateVibeTools(): void {
    this.state.vibeToolsActive = true;
    // In a full implementation, this would register special tools
    // like 'vibe-check', 'vibe-apply', etc. with the runtime
  }

  /** Deactivate vibe-specific tools. */
  private deactivateVibeTools(): void {
    this.state.vibeToolsActive = false;
    this.state.subagentCount = 0;
    // Unregister vibe tools
  }

  /** Increment subagent count when a vibe subagent starts. */
  incrementSubagentCount(): void {
    this.state.subagentCount++;
  }

  /** Decrement subagent count when a vibe subagent finishes. */
  decrementSubagentCount(): void {
    this.state.subagentCount = Math.max(0, this.state.subagentCount - 1);
  }

  /** Render vibe mode status for the status bar. */
  renderStatus(): string {
    if (!this.state.enabled) return '';
    const subagents =
      this.state.subagentCount > 0 ? ` (${this.state.subagentCount} subagents)` : '';
    return `🌈 Vibe${subagents}`;
  }

  /** Show vibe mode panel. */
  showVibePanel(): void {
    const panel = new Container();
    panel.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
    panel.addChild(new Spacer(1));
    panel.addChild(new Text(accent('🌈 Vibe Mode'), 1, 0));
    panel.addChild(new Spacer(1));
    panel.addChild(
      new Text(`Status: ${this.state.enabled ? accent('ENABLED') : dim('DISABLED')}`, 1, 0),
    );
    panel.addChild(
      new Text(
        `Vibe Tools: ${this.state.vibeToolsActive ? accent('ACTIVE') : dim('INACTIVE')}`,
        1,
        0,
      ),
    );
    panel.addChild(new Text(`Active Subagents: ${this.state.subagentCount}`, 1, 0));
    panel.addChild(new Spacer(1));
    panel.addChild(
      new Text(
        dim(`vibe mode provides a relaxed, creative coding experience with autonomous subagents.`),
      ),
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

  /** Handle key input for vibe mode panel. */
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

  /** Get a description of what vibe mode does. */
  static getDescription(): string {
    return `Vibe mode enables a relaxed, creative coding experience where autonomous subagents
can explore, experiment, and implement changes with minimal supervision.
Use it when you want to delegate exploratory work or try multiple approaches.`;
  }
}
