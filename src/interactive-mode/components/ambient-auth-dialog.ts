import { Container, Spacer, Text, matchesKey } from '@earendil-works/pi-tui';
import { accent, dim, safeText } from '../theme/theme.ts';
import { DynamicBorder } from './dynamic-border.ts';
import { keyHint } from '../keybinding-hints.ts';

export interface AmbientAuthDialogOptions {
  provider: LoginProviderOption;
  onBack?: () => void;
}

export interface LoginProviderOption {
  id: string;
  name: string;
  authType: 'oauth' | 'api_key' | 'both' | 'ambient';
  description?: string;
  ambientSources?: string[];
}

export class AmbientAuthDialogComponent extends Container {
  readonly capturesViewportInput = true;
  private provider: LoginProviderOption;
  private onBack: (() => void) | undefined;
  private _focused = false;

  constructor(options: AmbientAuthDialogOptions) {
    super();
    this.provider = options.provider;
    this.onBack = options.onBack;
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
    this.addChild(new Text(accent(`${this.provider.name} Ambient Auth`), 1, 0));
    this.addChild(new Spacer(1));

    if (this.provider.ambientSources && this.provider.ambientSources.length > 0) {
      this.addChild(new Text(dim('Detected credential sources:'), 1, 0));
      this.addChild(new Spacer(1));
      for (const source of this.provider.ambientSources) {
        this.addChild(new Text(`  ${accent('•')} ${safeText(source)}`, 1, 0));
      }
      this.addChild(new Spacer(1));
    } else {
      this.addChild(new Text(dim('No ambient credential sources detected.'), 1, 0));
      this.addChild(new Spacer(1));
    }

    this.addChild(
      new Text(dim('This provider uses ambient credentials from your environment.'), 1, 0),
    );
    this.addChild(
      new Text(dim('No manual login required - credentials are resolved automatically.'), 1, 0),
    );
    this.addChild(new Spacer(1));

    this.addChild(new Text(dim(`${keyHint('tui.select.cancel', 'back')}`), 0, 0));
    this.addChild(new Spacer(1));
  }

  handleInput(data: string): void {
    if (matchesKey(data, 'escape')) {
      this.onBack?.();
      return;
    }
  }
}
