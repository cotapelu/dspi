import { Container, Text, Spacer, matchesKey } from '@earendil-works/pi-tui';
import { accent, dim } from '../theme.ts';
import { keyHint } from '../keybinding-hints.ts';

export interface StartupNoticesOptions {
  /** Markdown content for the changelog */
  changelogMarkdown?: string;
  /** Extension changelog updates */
  extensionChangelogUpdates?: ExtensionChangelogUpdate[];
  /** Current UI settings */
  settings?: Record<string, unknown>;
  /** Current version */
  version: string;
  /** Callback when changelog is collapsed */
  onCollapseChangelog: () => void;
}

export interface ExtensionChangelogUpdate {
  name: string;
  version: string;
  changes: string[];
}

const DEFAULT_CHANGELOG = `
## lazydsh Changelog

### v0.2.0
- Added /bug command for reporting issues with crash details
- Added /share command to generate session share links
- Implemented status indicators (working/retry/compaction/idle)
- Added Header component with logo, version, and keybinding hints
- Implemented Login Dialog for OAuth/API key authentication
- Added Program Status (OSC 7501) shell integration
- Implemented External Editor integration (Ctrl+G)
- Added Copy Message to clipboard (Ctrl+X)
- Added Thinking Selector (Ctrl+T) to cycle reasoning effort
- Improved Assistant/User message components with OSC133 zones
- Fixed theme system with DA1 terminal color query and live reload
- Added Keybinding hints throughout UI

### v0.1.0
- Initial release of lazydsh
- Core TUI layout with header, transcript, pending queue, status, editor, footer
- Tool execution cards with expandable output
- Bash execution streaming with ANSI support
- Model selector with fuzzy search
- Session selector with threaded tree view
- Configurable keybindings with hot reload
- Theme system with token-based theming
- Deferred plugin loading for fast startup (<500ms)
`;

export class StartupNoticesComponent extends Container {
  readonly capturesViewportInput = true;
  private expanded = true;
  private _focused = false;
  private changelogMarkdown: string;
  private extensionChangelogUpdates: ExtensionChangelogUpdate[];
  private version: string;
  private onCollapseChangelog: () => void;

  constructor(options: StartupNoticesOptions) {
    super();
    this.changelogMarkdown = options.changelogMarkdown ?? DEFAULT_CHANGELOG;
    this.extensionChangelogUpdates = options.extensionChangelogUpdates ?? [];
    this.version = options.version;
    this.onCollapseChangelog = options.onCollapseChangelog;
    this.rebuild();
  }

  get focused(): boolean {
    return this._focused;
  }

  set focused(value: boolean) {
    this._focused = value;
  }

  private rebuild(): void {
    this.clear();
    this.addChild(new Spacer(1));
    this.addChild(new Text(accent('Startup Notices'), 0, 0));
    this.addChild(new Spacer(1));

    // Version info
    this.addChild(new Text(dim(`lazydsh v${this.version}`), 0, 0));
    this.addChild(new Spacer(1));

    // Changelog section
    if (this.expanded) {
      this.addChild(new Text(accent('Changelog'), 0, 0));
      this.addChild(new Spacer(1));

      // Parse and render changelog markdown
      const lines = this.changelogMarkdown.split('\n');
      for (const line of lines) {
        if (line.startsWith('## ')) {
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

      // Extension updates
      if (this.extensionChangelogUpdates.length > 0) {
        this.addChild(new Spacer(1));
        this.addChild(new Text(accent('Extension Updates'), 0, 0));
        this.addChild(new Spacer(1));
        for (const update of this.extensionChangelogUpdates) {
          this.addChild(new Text(`${accent(update.name)} ${dim(`v${update.version}`)}`, 0, 0));
          for (const change of update.changes) {
            this.addChild(new Text(`  • ${change}`, 0, 0));
          }
        }
      }
    } else {
      // Collapsed - show summary
      this.addChild(new Text(accent('Changelog (collapsed)'), 0, 0));
      this.addChild(new Spacer(1));
      this.addChild(new Text(dim('Press Enter/Space to expand'), 0, 0));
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
      this.expanded = !this.expanded;
      if (!this.expanded) {
        this.onCollapseChangelog();
      }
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
