import { Container, Text, Spacer, matchesKey } from '@earendil-works/pi-tui';
import { theme, accent, dim } from '../theme.ts';
import { keyHint } from '../keybinding-hints.ts';
import { DynamicBorder } from './dynamic-border.ts';

export interface WelcomeOptions {
  version: string;
  modelName: string;
  providerName: string;
  recentSessions: RecentSession[];
  lspServers: LspServerInfo[];
  onIntroPlay: () => void;
}

export interface RecentSession {
  id: string;
  title: string;
  directory?: string;
  modified: number;
}

export interface LspServerInfo {
  name: string;
  status: 'running' | 'stopped' | 'starting';
  command: string;
}

export class WelcomeComponent extends Container {
  readonly capturesViewportInput = true;
  private _focused = false;
  private version: string;
  private modelName: string;
  private providerName: string;
  private recentSessions: RecentSession[];
  private lspServers: LspServerInfo[];
  private onIntroPlay: () => void;

  constructor(options: WelcomeOptions) {
    super();
    this.version = options.version;
    this.modelName = options.modelName;
    this.providerName = options.providerName;
    this.recentSessions = options.recentSessions;
    this.lspServers = options.lspServers;
    this.onIntroPlay = options.onIntroPlay;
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

    // Title
    this.addChild(new Text(accent('Welcome to lazydsh!'), 0, 0));
    this.addChild(new Spacer(1));

    // Version info
    this.addChild(new Text(dim(`v${this.version}`), 0, 0));
    this.addChild(new Spacer(1));

    // Current model
    this.addChild(new Text(`${accent('Model:')} ${this.modelName} (${this.providerName})`, 0, 0));
    this.addChild(new Spacer(1));

    // Recent sessions
    if (this.recentSessions.length > 0) {
      this.addChild(new Text(accent('Recent Sessions'), 0, 0));
      this.addChild(new Spacer(1));
      for (const session of this.recentSessions.slice(0, 5)) {
        const date = new Date(session.modified).toLocaleDateString();
        this.addChild(
          new Text(`  ${session.title} ${dim(`(${session.id.slice(0, 8)} • ${date})`)}`, 0, 0),
        );
        if (session.directory) {
          this.addChild(new Text(`    ${dim(session.directory)}`, 0, 0));
        }
      }
      this.addChild(new Spacer(1));
    }

    // LSP servers
    if (this.lspServers.length > 0) {
      this.addChild(new Text(accent('LSP Servers'), 0, 0));
      this.addChild(new Spacer(1));
      for (const server of this.lspServers) {
        const statusColor =
          server.status === 'running'
            ? 'success'
            : server.status === 'starting'
              ? 'warning'
              : 'muted';
        this.addChild(
          new Text(
            `  ${server.name} [${theme.fg(statusColor, server.status)}] ${dim(server.command)}`,
            0,
            0,
          ),
        );
      }
      this.addChild(new Spacer(1));
    }

    // Quick start hints
    this.addChild(new Text(accent('Quick Start'), 0, 0));
    this.addChild(new Spacer(1));
    this.addChild(
      new Text(`  ${keyHint('tui.select.confirm', 'play')}  Play intro tutorial`, 0, 0),
    );
    this.addChild(
      new Text(`  ${keyHint('tui.select.confirm', 'new')}  Start new conversation`, 0, 0),
    );
    this.addChild(new Text(`  ${keyHint('tui.select.confirm', 'model')}  Select model`, 0, 0));
    this.addChild(
      new Text(`  ${keyHint('tui.select.confirm', 'help')}  Show all keybindings`, 0, 0),
    );
    this.addChild(new Spacer(1));

    // Footer hints
    this.addChild(
      new Text(
        dim(
          `${keyHint('tui.select.confirm', 'play intro')}  ${keyHint('tui.select.cancel', 'dismiss')}`,
        ),
      ),
    );

    this.addChild(new Spacer(1));
  }

  handleInput(data: string): void {
    if (matchesKey(data, 'enter') || matchesKey(data, 'space') || data === 'p' || data === 'P') {
      this.onIntroPlay();
      return;
    }
    if (matchesKey(data, 'escape')) {
      this.onCancel?.();
      return;
    }
    if (data === 'n' || data === 'N') {
      this.onNewSession?.();
      return;
    }
    if (data === 'm' || data === 'M') {
      this.onModelSelect?.();
      return;
    }
    if (data === 'h' || data === 'H' || data === '?') {
      this.onHelp?.();
      return;
    }
  }

  onCancel?: () => void;
  onNewSession?: () => void;
  onModelSelect?: () => void;
  onHelp?: () => void;
}
