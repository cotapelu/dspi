import { Container, Spacer, Text, Input, matchesKey } from '@earendil-works/pi-tui';
import { DynamicBorder } from './dynamic-border.ts';
import { accent, dim } from '../theme/theme.ts';
import { keyHint } from '../keybinding-hints.ts';

export interface ApiKeyLoginDialogOptions {
  providerId: string;
  providerName: string;
  onSubmit: (apiKey: string) => void;
  onCancel: () => void;
  onBack?: () => void;
}

export class ApiKeyLoginDialogComponent extends Container {
  readonly capturesViewportInput = true;
  private providerId: string;
  private providerName: string;
  private onSubmit: (apiKey: string) => void;
  private onCancel: () => void;
  private onBack: (() => void) | undefined;
  private input!: Input;
  private _focused = false;

  constructor(options: ApiKeyLoginDialogOptions) {
    super();
    this.providerId = options.providerId;
    this.providerName = options.providerName;
    this.onSubmit = options.onSubmit;
    this.onCancel = options.onCancel;
    this.onBack = options.onBack;
    this.rebuild();
  }

  get focused(): boolean {
    return this._focused;
  }

  set focused(value: boolean) {
    this._focused = value;
    this.input.focused = value;
  }

  private rebuild(): void {
    this.clear();
    this.addChild(new DynamicBorder());
    this.addChild(new Spacer(1));
    this.addChild(new Text(accent(`${this.providerName} API Key`), 1, 0));
    this.addChild(new Spacer(1));
    this.addChild(new Text(dim('Paste your API key below.'), 1, 0));
    this.addChild(new Spacer(1));

    this.input = new Input({
      prompt: accent('┃ '),
      placeholder: 'Paste your API key…',
      placeholderStyle: dim,
    });
    this.addChild(this.input);
    this.addChild(new Spacer(1));

    this.addChild(
      new Text(
        dim(
          `${keyHint('tui.select.confirm', 'submit')} · ${keyHint('tui.select.cancel', 'cancel')}`,
        ),
        0,
        0,
      ),
    );
    this.addChild(new Spacer(1));
  }

  handleInput(data: string): void {
    if (matchesKey(data, 'enter')) {
      const value = this.input.getValue().trim();
      if (value) {
        this.onSubmit(value);
      }
      return;
    }
    if (matchesKey(data, 'escape')) {
      this.onBack?.();
      this.onCancel();
      return;
    }
    this.input.handleInput(data);
  }
}
