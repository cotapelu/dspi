import { Container, Spacer, Text, matchesKey } from '@earendil-works/pi-tui';
import { theme } from '../theme/theme.ts';
import { DynamicBorder } from './dynamic-border.ts';
import { accent, dim } from '../theme/theme.ts';
import { keyHint } from '../keybinding-hints.ts';

export interface LoginAuthTypeSelectorOptions {
  providerOptions: LoginProviderOption[];
  onSelect: (authType: 'oauth' | 'api_key') => void;
  onCancel: () => void;
}

export interface LoginProviderOption {
  id: string;
  name: string;
  authType: 'oauth' | 'api_key' | 'both';
  description?: string;
}

export class LoginAuthTypeSelectorComponent extends Container {
  readonly capturesViewportInput = true;
  private options: LoginProviderOption[];
  private onSelect: (authType: 'oauth' | 'api_key') => void;
  private onCancel: () => void;
  private _focused = false;

  constructor(options: LoginAuthTypeSelectorOptions) {
    super();
    this.options = options.providerOptions;
    this.onSelect = options.onSelect;
    this.onCancel = options.onCancel;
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
    this.addChild(new DynamicBorder((s) => theme.fg('accent', s)));
    this.addChild(new Spacer(1));

    this.addChild(new Text(accent('How would you like to log in?'), 1, 0));
    this.addChild(new Spacer(1));

    // OAuth option
    const hasOAuth = this.options.some((o) => o.authType === 'oauth' || o.authType === 'both');
    const hasApiKey = this.options.some((o) => o.authType === 'api_key' || o.authType === 'both');

    if (hasOAuth) {
      this.addChild(
        new Text(`${accent('→')} ${accent('Log in with your account')} ${dim('(OAuth)')}`, 1, 0),
      );
      this.addChild(new Spacer(1));
    }

    if (hasApiKey) {
      this.addChild(new Text(`  ${accent('Use an API key')} ${dim('(API key)')}`, 1, 0));
      this.addChild(new Spacer(1));
    }

    this.addChild(new Spacer(1));
    this.addChild(
      new Text(
        dim(
          `${keyHint('tui.select.confirm', 'select')} · ${keyHint('tui.select.cancel', 'cancel')}`,
        ),
        0,
        0,
      ),
    );
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s) => theme.fg('accent', s)));
  }

  handleInput(data: string): void {
    if (matchesKey(data, 'enter')) {
      // Default to OAuth if available, otherwise API key
      const hasOAuth = this.options.some((o) => o.authType === 'oauth' || o.authType === 'both');
      this.onSelect(hasOAuth ? 'oauth' : 'api_key');
      return;
    }
    if (matchesKey(data, 'escape')) {
      this.onCancel();
      return;
    }
    if (data === '1' || data === 'o' || data === 'O') {
      const hasOAuth = this.options.some((o) => o.authType === 'oauth' || o.authType === 'both');
      if (hasOAuth) this.onSelect('oauth');
      return;
    }
    if (data === '2' || data === 'a' || data === 'A') {
      const hasApiKey = this.options.some((o) => o.authType === 'api_key' || o.authType === 'both');
      if (hasApiKey) this.onSelect('api_key');
      return;
    }
    if (matchesKey(data, 'escape')) {
      this.onCancel();
      return;
    }
  }
}
