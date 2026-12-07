import { Container, Spacer, Text, matchesKey } from '@earendil-works/pi-tui';
import { DynamicBorder } from './dynamic-border.ts';
import { accent, dim } from '../theme/theme.ts';
import { keyHint } from '../keybinding-hints.ts';

export interface RadiusMCPOfferOptions {
  providerName: string;
  onAccept: () => void;
  onDecline: () => void;
}

export class RadiusMCPOfferComponent extends Container {
  readonly capturesViewportInput = true;
  private providerName: string;
  private onAccept: () => void;
  private onDecline: () => void;
  private _focused = false;

  constructor(options: RadiusMCPOfferOptions) {
    super();
    this.providerName = options.providerName;
    this.onAccept = options.onAccept;
    this.onDecline = options.onDecline;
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
    this.addChild(new DynamicBorder());
    this.addChild(new Spacer(1));
    this.addChild(new Text(accent('Radius MCP Server Available'), 1, 0));
    this.addChild(new Spacer(1));

    this.addChild(new Text(`${accent(this.providerName)} offers a Radius MCP server.`, 1, 0));
    this.addChild(new Spacer(1));
    this.addChild(
      new Text(dim('Radius provides local tool execution with full filesystem access.'), 1, 0),
    );
    this.addChild(
      new Text(dim('This allows the agent to run commands directly on your machine.'), 1, 0),
    );
    this.addChild(new Spacer(1));
    this.addChild(
      new Text(dim('⚠ This grants the agent full access to your local filesystem.'), 1, 0),
    );
    this.addChild(new Spacer(1));

    this.addChild(
      new Text(
        dim(
          `${keyHint('tui.select.confirm', 'accept')} · ${keyHint('tui.select.cancel', 'decline')}`,
        ),
        0,
        0,
      ),
    );
    this.addChild(new Spacer(1));
  }

  handleInput(data: string): void {
    if (matchesKey(data, 'enter') || data === 'y' || data === 'Y' || data === 'a' || data === 'A') {
      this.onAccept();
      return;
    }
    if (
      matchesKey(data, 'escape') ||
      data === 'n' ||
      data === 'N' ||
      data === 'd' ||
      data === 'D'
    ) {
      this.onDecline();
      return;
    }
  }
}
