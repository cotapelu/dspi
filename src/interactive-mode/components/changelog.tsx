import { Container, Text, Spacer, matchesKey } from '@earendil-works/pi-tui';
import { theme, accent, dim } from '../theme.ts';
import { keyHint } from '../keybinding-hints.ts';
import { DynamicBorder } from './dynamic-border.ts';

export interface ChangelogOptions {
  markdown: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export class ChangelogDisplayComponent extends Container {
  readonly capturesViewportInput = true;
  private collapsed: boolean;
  private markdown: string;
  private onToggleCollapse: () => void;
  private _focused = false;

  constructor(options: ChangelogOptions) {
    super();
    this.markdown = options.markdown;
    this.collapsed = options.collapsed;
    this.onToggleCollapse = options.onToggleCollapse;
    this.rebuild();
  }

  get focused(): boolean {
    return this._focused;
  }

  set focused(value: boolean) {
    this._focused = value;
  }

  setCollapsed(collapsed: boolean): void {
    this.collapsed = collapsed;
    this.rebuild();
  }

  private rebuild(): void {
    this.clear();
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s) => theme.fg('accent', s)));
    this.addChild(new Spacer(1));

    if (this.collapsed) {
      // Show collapsed version
      this.addChild(new Text(accent('Changelog (collapsed)'), 0, 0));
      this.addChild(new Spacer(1));
      this.addChild(new Text(dim('Press Enter/Space to expand'), 0, 0));
    } else {
      // Parse and render markdown
      const lines = this.markdown.split('\n');
      for (const line of lines) {
        if (line.startsWith('# ')) {
          this.addChild(new Text(accent(line.slice(2)), 0, 0));
        } else if (line.startsWith('## ')) {
          this.addChild(new Text(accent(line.slice(3)), 0, 0));
        } else if (line.startsWith('### ')) {
          this.addChild(new Text(accent(line.slice(4)), 0, 0));
        } else if (line.startsWith('- ') || line.startsWith('* ')) {
          this.addChild(new Text(`  • ${line.slice(2)}`, 0, 0));
        } else if (line.trim()) {
          this.addChild(new Text(line, 0, 0));
        } else {
          this.addChild(new Spacer(1));
        }
      }
    }

    this.addChild(new Spacer(1));
    this.addChild(
      new Text(
        dim(
          `${keyHint('tui.select.confirm', 'toggle')} ${keyHint('tui.select.cancel', 'dismiss')}`,
        ),
      ),
    );
  }

  handleInput(data: string): void {
    if (matchesKey(data, 'enter') || matchesKey(data, 'space')) {
      this.collapsed = !this.collapsed;
      this.onToggleCollapse();
      this.rebuild();
      return;
    }
    if (matchesKey(data, 'escape')) {
      this.onCancel?.();
      return;
    }
  }

  onCancel?: () => void;
}
