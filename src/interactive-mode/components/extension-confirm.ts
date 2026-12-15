import { Container, Text, Spacer } from '@earendil-works/pi-tui';
import { getKeybindings } from '@earendil-works/pi-tui';
import { theme } from '../theme/theme.ts';
import { DynamicBorder } from './dynamic-border.ts';
import { keyHint } from '../keybinding-hints.ts';
import { EXTENSION_CONFIRM_COUNTDOWN_MS } from '../../utils/constants.ts';

export interface ExtensionConfirmOptions {
  timeout?: number;
  tui?: { requestRender: () => void };
}

/**
 * Extension Confirm Dialog Component
 *
 * Simple yes/no confirmation dialog for extensions.
 * Ported from pi-coding-agent's `extension-confirm.js`.
 */
export class ExtensionConfirmComponent extends Container {
  private onConfirmCallback: () => void;
  private onCancelCallback: () => void;
  private titleText: Text;
  private countdown: ReturnType<typeof setInterval> | undefined;
  private timeoutSeconds: number;
  private baseTitle: string;

  constructor(
    title: string,
    message: string,
    onConfirm: () => void,
    onCancel: () => void,
    opts?: ExtensionConfirmOptions,
  ) {
    super();
    this.onConfirmCallback = onConfirm;
    this.onCancelCallback = onCancel;
    this.timeoutSeconds = opts?.timeout ?? 0;
    this.baseTitle = title;

    this.addChild(new DynamicBorder());
    this.addChild(new Spacer(1));
    this.titleText = new Text(theme.fg('accent', theme.bold(title)), 1, 0);
    this.addChild(this.titleText);
    this.addChild(new Spacer(1));
    this.addChild(new Text(theme.fg('text', message), 1, 0));
    this.addChild(new Spacer(1));

    if (this.timeoutSeconds > 0 && opts?.tui) {
      this.startCountdown(opts.tui);
    }

    this.addChild(
      new Text(
        `${keyHint('tui.select.confirm', 'yes')}  ${keyHint('tui.select.cancel', 'no')}`,
        1,
        0,
      ),
    );
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder());
  }

  private startCountdown(tui: { requestRender: () => void }): void {
    let remaining = this.timeoutSeconds;
    this.countdown = setInterval(() => {
      remaining--;
      if (remaining <= 0) {
        this.stopCountdown();
        this.onCancelCallback();
        return;
      }
      this.titleText.setText(theme.fg('accent', theme.bold(`${this.baseTitle} (${remaining}s)`)));
      tui.requestRender();
    }, EXTENSION_CONFIRM_COUNTDOWN_MS);
  }

  private stopCountdown(): void {
    if (this.countdown) {
      clearInterval(this.countdown);
      this.countdown = undefined;
    }
  }

  handleInput(keyData: string): void {
    const kb = getKeybindings();
    if (kb.matches(keyData, 'tui.select.confirm') || keyData === 'y' || keyData === 'Y') {
      this.stopCountdown();
      this.onConfirmCallback();
    } else if (
      kb.matches(keyData, 'tui.select.cancel') ||
      keyData === 'n' ||
      keyData === 'N' ||
      keyData === 'Escape'
    ) {
      this.stopCountdown();
      this.onCancelCallback();
    }
  }

  dispose(): void {
    this.stopCountdown();
  }
}
