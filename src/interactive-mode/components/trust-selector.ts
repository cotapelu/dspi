/**
 * Trust Selector Component
 *
 * Renders project trust options and lets the user save a trust decision for a
 * directory. Ported from pi-coding-agent's `trust-selector.js`, made
 * self-contained (the caller supplies trust options instead of depending on
 * pi's trust-manager, since DSH has no equivalent store).
 */

import { Container, getKeybindings, Spacer, Text } from '@earendil-works/pi-tui';
import { theme } from '../theme/theme.ts';
import { DynamicBorder } from './dynamic-border.ts';
import { keyHint, rawKeyHint } from '../keybinding-hints.ts';

export interface TrustOption {
  label: string;
  trusted: boolean;
  /** Where the decision would be persisted; `undefined` = session-only. */
  savedPath?: string;
  updates: boolean;
}

export interface TrustDecision {
  decision: boolean;
  path: string;
}

export interface TrustSelectorOptions {
  cwd: string;
  trustOptions: TrustOption[];
  savedDecision: TrustDecision | null;
  projectTrusted: boolean;
  onSelect: (result: { trusted: boolean; updates: boolean }) => void;
  onCancel: () => void;
}

function formatDecision(trustPath: string | undefined, decision: TrustDecision | null): string {
  if (decision === null) {
    return 'none';
  }
  const label = decision.decision ? 'trusted' : 'untrusted';
  if (trustPath !== undefined && decision.path !== trustPath) {
    return `${label} (inherited from ${decision.path})`;
  }
  return `${label} (${decision.path})`;
}

/**
 * Component that renders a project trust selector.
 */
export class TrustSelectorComponent extends Container {
  private selectedIndex: number;
  private listContainer: Container;
  private trustOptions: TrustOption[];
  private savedDecision: TrustDecision | null;
  private onSelectCallback: (result: { trusted: boolean; updates: boolean }) => void;
  private onCancelCallback: () => void;

  constructor(options: TrustSelectorOptions) {
    super();
    this.savedDecision = options.savedDecision;
    this.trustOptions = options.trustOptions;
    this.selectedIndex = Math.max(
      0,
      this.trustOptions.findIndex((option) => this.isSavedOption(option))
    );
    this.onSelectCallback = options.onSelect;
    this.onCancelCallback = options.onCancel;

    this.renderHeader(options);
    this.listContainer = new Container();
    this.addChild(this.listContainer);
    this.addChild(new Spacer(1));
    this.addChild(
      new Text(
        rawKeyHint('↑↓', 'navigate') +
          '  ' +
          keyHint('tui.select.confirm', 'save') +
          '  ' +
          keyHint('tui.select.cancel', 'cancel'),
        1,
        0
      )
    );
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder());
    this.updateList();
  }

  private renderHeader(options: TrustSelectorOptions): void {
    this.addChild(new DynamicBorder());
    this.addChild(new Spacer(1));
    this.addChild(new Text(theme.fg('accent', theme.bold('Project trust')), 1, 0));
    this.addChild(new Text(theme.fg('muted', options.cwd), 1, 0));
    this.addChild(new Spacer(1));
    this.addChild(
      new Text(
        theme.fg(
          'muted',
          `Saved decision: ${formatDecision(this.trustOptions[0]?.savedPath, options.savedDecision)}`
        ),
        1,
        0
      )
    );
    this.addChild(
      new Text(
        theme.fg('muted', `Current session: ${options.projectTrusted ? 'trusted' : 'untrusted'}`),
        1,
        0
      )
    );
    this.addChild(new Spacer(1));
  }

  private isSavedOption(option: TrustOption): boolean {
    return (
      option.savedPath !== undefined &&
      this.savedDecision?.decision === option.trusted &&
      this.savedDecision.path === option.savedPath
    );
  }

  private updateList(): void {
    this.listContainer.clear();
    for (let i = 0; i < this.trustOptions.length; i++) {
      const option = this.trustOptions[i];
      if (!option) continue;
      const isSelected = i === this.selectedIndex;
      const isCurrent = this.isSavedOption(option);
      const currentMarker = isCurrent ? theme.fg('accent', '✓ ') : '  ';
      const prefix = isSelected ? theme.fg('accent', '→ ') : '  ';
      const label = isSelected ? theme.fg('accent', option.label) : theme.fg('text', option.label);
      this.listContainer.addChild(new Text(`${prefix}${currentMarker}${label}`, 1, 0));
    }
  }

  handleInput(keyData: string): void {
    const kb = getKeybindings();
    if (kb.matches(keyData, 'tui.select.up') || keyData === 'k') {
      this.selectedIndex = Math.max(0, this.selectedIndex - 1);
      this.updateList();
    } else if (kb.matches(keyData, 'tui.select.down') || keyData === 'j') {
      this.selectedIndex = Math.min(this.trustOptions.length - 1, this.selectedIndex + 1);
      this.updateList();
    } else if (kb.matches(keyData, 'tui.select.confirm') || keyData === '\n') {
      const selected = this.trustOptions[this.selectedIndex];
      if (selected) {
        this.onSelectCallback({ trusted: selected.trusted, updates: selected.updates });
      }
    } else if (kb.matches(keyData, 'tui.select.cancel')) {
      this.onCancelCallback();
    }
  }
}
