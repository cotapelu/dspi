/**
 * Login Dialog Component
 *
 * Consolidates the three DSH authentication prompt shapes into one component:
 * a masked secret input (API key), a select list (login method), and an OAuth
 * notice (URL + device code) with a spinner while the flow runs.
 *
 * Ported from pi-coding-agent's LoginDialogComponent.
 */

import {
  Container,
  Input,
  Loader,
  matchesKey,
  Spacer,
  Text,
  type Component,
} from '@earendil-works/pi-tui';
import { theme, accent, dim, safeText } from '../theme/theme.ts';
import { DynamicBorder } from './dynamic-border.ts';
import { keyHint } from '../keybinding-hints.ts';
import { narrowedUi } from '../tui-renderer.ts';
import { AuthUrlComponent } from './auth-url.ts';

export type LoginPromptKind = 'secret' | 'select' | 'notice';

export interface LoginPrompt {
  kind: LoginPromptKind;
  message: string;
  /** For `select`: the choices the provider flow offers. */
  options?: { id: string; label: string; description?: string }[];
  /** For `notice`: the URL to open and the device code to show. */
  url?: string;
  code?: string;
  /**
   * Title for the `secret` step, replacing the flow's generic question. The
   * authorization seam names the route it is asking about ("<Provider> API
   * Key") so the prompt reads as that provider's, not as a bare text field.
   */
  title?: string;
  /** Line under the `secret` title explaining what to paste. */
  instruction?: string;
  /** Placeholder the flow asked for, falling back to the component's own. */
  placeholder?: string;
}

/** Fold an option id down to the letters and digits a shortcut can be read from. */
function optionKey(id: string): string {
  return id.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/** The OAuth row of a login-method select, when the flow offers one. */
function isOAuthId(id: string): boolean {
  return optionKey(id) === 'oauth';
}

/** The API-key row of a login-method select, when the flow offers one. */
function isApiKeyId(id: string): boolean {
  return optionKey(id).startsWith('apikey');
}

/**
 * The option Enter settles on: OAuth when the flow offers it, else the row the
 * human already highlighted. Enter therefore keeps its "sign in with your
 * account" preference instead of silently taking the first listed method.
 */
export function preferredSelectOption<T extends { id: string }>(
  options: readonly T[],
  optionIndex: number
): T | undefined {
  return options.find((option) => isOAuthId(option.id)) ?? options[optionIndex];
}

/**
 * The option a letter shortcut names: `o` for the OAuth row, `a` for the
 * API-key row. A flow listing neither (a Codex browser/device-code choice)
 * answers no letter, so the digits and arrows stay the way through it.
 */
export function shortcutSelectOption<T extends { id: string }>(
  key: string,
  options: readonly T[]
): T | undefined {
  const letter = key.toLowerCase();
  if (letter === 'o') return options.find((option) => isOAuthId(option.id));
  if (letter === 'a') return options.find((option) => isApiKeyId(option.id));
  return undefined;
}

/** The `o`/`a` letters a select step answers, shown in its hint line. */
export function selectShortcutHint(options: readonly { id: string }[]): string {
  const oauth = shortcutSelectOption('o', options) !== undefined;
  const apiKey = shortcutSelectOption('a', options) !== undefined;
  return oauth && apiKey ? ' · o/a' : '';
}

/** One prompt, one promise: settle it or cancel it. */
export class LoginDialog extends Container {
  readonly capturesViewportInput = true;

  private readonly prompt: LoginPrompt;
  private readonly tui: { requestRender: () => void };
  private settle: ((value: string | null) => void) | undefined;
  private loader: Loader | undefined;
  private input: Input | undefined;
  private authUrl: AuthUrlComponent | undefined;
  private optionIndex = 0;
  private disposed = false;

  constructor(prompt: LoginPrompt, tui: { requestRender: () => void }) {
    super();
    this.prompt = prompt;
    this.tui = tui;
    this.rebuild();
  }

  /** Wait for the user's answer. Resolves `null` when cancelled. */
  whenDone(): Promise<string | null> {
    return new Promise<string | null>((resolve) => {
      this.settle = resolve;
    });
  }

  /** Cancel an outstanding prompt, e.g. when the flow aborts. */
  cancel(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loader?.stop();
    this.settle?.(null);
  }

  private done(value: string | null): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loader?.stop();
    this.settle?.(value);
  }

  private rebuild(): void {
    this.clear();
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s) => theme.fg('accent', s)));
    this.addChild(new Spacer(1));
    this.addChild(new Text(theme.bold(safeText(this.prompt.title ?? this.prompt.message)), 1, 0));
    if (this.prompt.instruction !== undefined) {
      this.addChild(new Spacer(1));
      this.addChild(new Text(dim(safeText(this.prompt.instruction)), 1, 0));
    }
    this.addChild(new Spacer(1));

    switch (this.prompt.kind) {
      case 'notice':
        this.renderNotice();
        break;
      case 'select':
        this.renderSelect();
        break;
      default:
        this.renderSecret();
        break;
    }

    this.addChild(new Spacer(1));
    this.addChild(this.hintLine());
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s) => theme.fg('accent', s)));
  }

  private renderNotice(): void {
    const url = this.prompt.url;
    const code = this.prompt.code;
    if (url !== undefined) {
      this.authUrl = new AuthUrlComponent(this.tui, url);
      this.addChild(this.authUrl);
      this.addChild(new Text(dim('Opening your browser…'), 1, 0));
    }
    if (code !== undefined) {
      this.addChild(new Spacer(1));
      this.addChild(new Text(`${dim('Device code:')} ${theme.bold(safeText(code))}`, 1, 0));
      this.addChild(new Spacer(1));
      // Device code action hint
      const hint = new Text(
        dim(`${keyHint('tui.select.confirm', 'open browser and copy code')}`),
        1,
        0
      );
      this.addChild(hint);
      this.tui.requestRender();
      // Handle Enter key for device code action
      const originalHandleInput = this.handleInput.bind(this);
      this.handleInput = (data: string) => {
        if (matchesKey(data, 'enter')) {
          void this.activateDeviceCode();
          return;
        }
        originalHandleInput(data);
      };
    }
    this.addChild(new Spacer(1));
    this.loader = new Loader(
      narrowedUi(this.tui),
      (spinner) => theme.fg('accent', spinner),
      (text) => theme.fg('muted', text),
      'Waiting for authorization…'
    );
    this.addChild(this.loader);
  }

  private async activateDeviceCode(): Promise<void> {
    if (!this.authUrl) return;
    void this.authUrl.copy();
    const { openAuthUrl } = await import('../open-url.ts');
    try {
      const target = this.prompt.url;
      if (target && /^https?:\/\//.test(target)) void openAuthUrl(target);
    } catch {
      // Launcher failures must not interrupt login.
    }
  }

  private renderSelect(): void {
    const options = this.prompt.options ?? [];
    if (options.length === 0) {
      this.addChild(new Text(theme.fg('muted', '  No options available'), 1, 0));
      return;
    }
    options.forEach((option, index) => {
      const selected = index === this.optionIndex;
      const cursor = selected ? theme.fg('accent', '› ') : '  ';
      const label = selected ? theme.fg('accent', option.label) : option.label;
      const description =
        option.description !== undefined && option.description.trim() !== ''
          ? ` ${theme.fg('muted', `· ${option.description}`)}`
          : '';
      this.addChild(new Text(`${cursor}${label}${description}`, 1, 0));
    });
  }

  private renderSecret(): void {
    this.input = new Input({
      prompt: accent('┃ '),
      placeholder: this.prompt.placeholder ?? 'Paste your key…',
      placeholderStyle: dim,
    });
    this.addChild(this.input);
  }

  private hintLine(): Component {
    switch (this.prompt.kind) {
      case 'secret':
        return new Text(
          dim(
            `${keyHint('tui.select.confirm', 'submit')} · ${keyHint('tui.select.cancel', 'cancel')}`
          ),
          0,
          0
        );
      case 'select':
        return new Text(
          dim(
            `${keyHint('tui.select.down', 'move')} · ${keyHint('tui.select.confirm', 'select')} · ${keyHint('tui.select.cancel', 'cancel')}${selectShortcutHint(this.prompt.options ?? [])}`
          ),
          0,
          0
        );
      case 'notice':
        return new Text(
          dim(
            `${keyHint('tui.select.confirm', 'open browser and copy code')} · ${keyHint('tui.select.cancel', 'cancel')}`
          ),
          0,
          0
        );
      default:
        return new Text(dim(`${keyHint('tui.select.cancel', 'cancel')}`), 0, 0);
    }
  }

  get focused(): boolean {
    return (this.input?.focused ?? false) || this.authUrl !== undefined;
  }

  set focused(value: boolean) {
    if (this.input !== undefined) this.input.focused = value;
  }

  handleInput(data: string): void {
    if (this.prompt.kind === 'notice') return this.handleNoticeInput(data);
    if (this.prompt.kind === 'select') return this.handleSelectInput(data);
    this.handleSecretInput(data);
  }

  private handleNoticeInput(data: string): void {
    // The OAuth notice is cancelled with Escape, Enter activates device code
    if (matchesKey(data, 'escape')) this.done(null);
  }

  private handleSelectInput(data: string): void {
    const options = this.prompt.options ?? [];
    if (data === 'up' || data === 'down') {
      const delta = data === 'up' ? -1 : 1;
      this.optionIndex = Math.max(0, Math.min(options.length - 1, this.optionIndex + delta));
      this.rebuild();
      this.tui.requestRender();
      return;
    }
    if (matchesKey(data, 'enter')) {
      this.done(preferredSelectOption(options, this.optionIndex)?.id ?? null);
      return;
    }
    if (/^[1-9]$/.test(data)) {
      const option = options[Number(data) - 1];
      if (option !== undefined) this.done(option.id);
      return;
    }
    const shortcut = shortcutSelectOption(data, options);
    if (shortcut !== undefined) {
      this.done(shortcut.id);
      return;
    }
    if (matchesKey(data, 'escape')) this.done(null);
  }

  private handleSecretInput(data: string): void {
    if (this.input === undefined) return;
    if (matchesKey(data, 'enter')) {
      // An empty answer is a no-op, not a cancellation: a stray Enter on the
      // API-key step must not end the attempt the human is in the middle of.
      const value = this.input.getValue().trim();
      if (value !== '') this.done(value);
      return;
    }
    if (matchesKey(data, 'escape')) {
      this.done(null);
      return;
    }
    this.input.handleInput(data);
    this.tui.requestRender();
  }
}
