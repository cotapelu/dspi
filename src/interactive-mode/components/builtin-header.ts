import { Spacer, Text, type Component } from '@earendil-works/pi-tui';
import { theme } from '../theme/theme.ts';
import { packageVersion } from '../utils/version.ts';

/** Official deepseek.com SVG silhouette sampled into 2×4 Braille cells. */
const whale = [
  '    ⣀⣤⣤⣤⣤⣤⣴⣶⣿⠃   ⣸⣧⣀    ⢀⣀',
  ' ⢀⣴⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣦⣄  ⢸⣿⣿⣷⣴⣶⣶⣿⡏',
  '⢀⣾⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣷⣄ ⠙⢿⣿⣿⣿⡿⠋',
  '⣼⣿⠉⠉⠉⠙⠛⠿⣿⣿⣿⣿⣿⡿⠛⢿⣿⣷⣦⣿⣿⡏',
  '⣿⣿⡀     ⠈⠻⣿⣿⣿⣯⣷ ⠙⣿⣿⣿⣿⠃',
  '⠸⣿⣧       ⠈⢻⣿⣿⣿⣷⣶⣿⣿⣿⠏',
  ' ⠻⣿⣷⡀   ⢀⣀  ⠙⣿⣿⣿⣿⣿⣿⠋',
  '  ⠙⢿⣿⣶⣄⣀⣈⣿⣷⣦⣀⠈⠻⣿⣿⣿⣧⣄⡀',
  '    ⠙⠻⢿⣿⣿⣿⣿⣿⣿⣿⠷⠊⠉⠛⠛⠋⠁',
  '        ⠈⠉⠉⠉⠁',
];

export interface BuiltInHeaderOptions {
  version: string;
  keyHints: string[];
  showLogo: boolean;
  onLogoClick: (column: number, row: number) => void;
  expansionState: boolean;
  onExpansionChange: (expanded: boolean) => void;
}

function version(): string {
  return packageVersion();
}

function withLogo(hints: string): string {
  const lines = whale.map((line) => theme.fg('accent', line));
  const [first, second, third] = lines;
  return `${first} ${theme.fg('dim', `v${version()}`)}\n${second ?? ''} ${hints}\n${third ?? ''}`;
}

function expandedInstructions(keyHints: string[]): string {
  return keyHints.join('\n');
}

function compactInstructions(keyHints: string[]): string {
  return keyHints.join(theme.fg('muted', ' · '));
}

export class BuiltInHeaderComponent implements Component {
  private expansionState: boolean;
  private showLogo: boolean;
  private keyHints: string[];
  private version: string;
  private onExpansionChange: (expanded: boolean) => void;
  private onLogoClick: (column: number, row: number) => void;
  private cachedWidth = -1;
  private cachedLines?: string[];

  constructor(options: BuiltInHeaderOptions) {
    this.version = options.version;
    this.keyHints = options.keyHints;
    this.showLogo = options.showLogo;
    this.onLogoClick = options.onLogoClick;
    this.expansionState = options.expansionState;
    this.onExpansionChange = options.onExpansionChange;
  }

  setExpanded(expanded: boolean): void {
    this.expansionState = expanded;
    this.cachedWidth = -1;
    this.onExpansionChange(expanded);
  }

  isExpanded(): boolean {
    return this.expansionState;
  }

  invalidate(): void {
    this.cachedWidth = -1;
    this.cachedLines = undefined;
  }

  private content(): string {
    if (this.expansionState) {
      return `${withLogo(expandedInstructions(this.keyHints))}\n`;
    } else {
      return `${withLogo(compactInstructions(this.keyHints))}\n`;
    }
  }

  render(width: number): string[] {
    if (this.cachedLines !== undefined && this.cachedWidth === width) return this.cachedLines;
    const lines = [new Spacer(1), new Text(this.content(), 1, 0), new Spacer(1)].flatMap(
      (component) => component.render(width),
    );
    this.cachedWidth = width;
    this.cachedLines = lines;
    return lines;
  }

  handleMouse?(
    event: import('@earendil-works/pi-tui').TuiMouseEvent,
  ): import('@earendil-works/pi-tui').TuiMouseEventResult | undefined {
    if (event.type !== 'click' || event.button !== 'left') return undefined;
    // Check if click is on logo area (first few lines)
    if (event.y < 5 && this.showLogo) {
      this.onLogoClick(event.x, event.y);
      return { handled: true };
    }
    // Toggle expansion on click
    this.setExpanded(!this.expansionState);
    return { handled: true };
  }
}
