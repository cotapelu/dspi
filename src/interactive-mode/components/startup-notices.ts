/**
 * Startup Notices Component
 *
 * The dismissible panel for `runStartupChecks()` warnings. The deleted
 * predecessor of this file bundled a changelog viewer (now `changelog.ts`,
 * opened by `/changelog`) and an "Extension Updates" section with no
 * producer; what survived as a real gap was the channel itself — the checks
 * ran at boot and their warnings reached no surface. This panel is that
 * channel: rows only, Esc/Enter dismisses.
 */

import { Container, Spacer, Text, matchesKey } from '@earendil-works/pi-tui';
import type { TUI } from '@earendil-works/pi-tui';
import { theme, accent, dim } from '../theme/theme.ts';
import { keyHint } from '../keybinding-hints.ts';
import { DynamicBorder } from './dynamic-border.ts';

export interface StartupNoticesOptions {
  notices: readonly string[];
  tui: TUI;
  onCancel: () => void;
}

export class StartupNoticesComponent extends Container {
  private notices: readonly string[];
  private tui: TUI;
  private onCancelCallback: () => void;

  constructor(options: StartupNoticesOptions) {
    super();
    this.notices = options.notices;
    this.tui = options.tui;
    this.onCancelCallback = options.onCancel;
    this.rebuild();
  }

  private rebuild(): void {
    this.children.length = 0;
    this.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
    this.addChild(new Spacer(1));
    this.addChild(new Text(accent('⚠ Startup Notices'), 1, 0));
    this.addChild(new Spacer(1));
    for (const notice of this.notices) {
      this.addChild(new Text(`${theme.fg('warning', '•')} ${notice}`, 1, 0));
    }
    this.addChild(new Spacer(1));
    this.addChild(new Text(dim(`${keyHint('tui.select.confirm', 'continue')}`), 1, 0));
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s: string) => theme.fg('accent', s)));
    this.tui.requestRender();
  }

  handleInput(data: string): void {
    if (matchesKey(data, 'escape') || matchesKey(data, 'enter')) {
      this.onCancelCallback();
    }
  }
}
