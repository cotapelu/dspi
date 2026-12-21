/**
 * Footer Data Provider
 *
 * Provides dynamic data for the footer component:
 * - Git branch detection
 * - Extension status registry
 * - CWD formatting
 * - Available provider count
 */
import { spawn } from 'node:child_process';
import { existsSync, watch, type FSWatcher } from 'node:fs';
import { resolve, relative, isAbsolute, sep, join } from 'node:path';
import { sanitizeStatusText } from './shared-utils.ts';
import type { TodoItem } from './todo-hud.ts';
import type { SubagentInfo } from '../runtime/contract.ts';

/** Format CWD for footer display, replacing home with ~ */
export function formatCwdForFooter(cwd: string, home?: string): string {
  if (!home) return cwd;
  const resolvedCwd = resolve(cwd);
  const resolvedHome = resolve(home);
  const relativeToHome = relative(resolvedHome, resolvedCwd);
  const isInsideHome =
    relativeToHome === '' ||
    (relativeToHome !== '..' &&
      !relativeToHome.startsWith(`..${sep}`) &&
      !isAbsolute(relativeToHome));
  if (!isInsideHome) return cwd;
  return relativeToHome === '' ? '~' : `~${sep}${relativeToHome}`;
}

/** Data provider interface for footer */
export interface FooterDataProvider {
  getGitBranch(): string | undefined;
  getExtensionStatuses(): Map<string, string>;
  setExtensionStatus(key: string, text: string): void;
  removeExtensionStatus(key: string): void;
  clearExtensionStatuses(): void;
  getAvailableProviderCount(): number;
  setAvailableProviderCount(count: number): void;
  /** The agent's current todo list (latest `todo/write` snapshot). */
  getTodos(): TodoItem[];
  setTodos(todos: TodoItem[]): void;
  /** This session's discovered subagent children. */
  getSubagents(): SubagentInfo[];
  setSubagents(subagents: SubagentInfo[]): void;
  onBranchChange(callback: () => void): void;
  setCwd(cwd: string): void;
  getCwd(): string;
  dispose(): void;
}

interface BranchState {
  cwd: string;
  gitBranch: string | undefined;
  callbacks: (() => void)[];
}

/** Update git branch and notify listeners */
function updateGitBranch(state: BranchState): void {
  const child = spawn('git', ['branch', '--show-current'], {
    cwd: state.cwd,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  let output = '';
  child.stdout.setEncoding('utf-8');
  child.stdout.on('data', (chunk) => {
    output += chunk;
  });
  child.on('close', (code) => {
    if (code !== 0) return;
    const newBranch = output?.trim();
    if (newBranch !== state.gitBranch) {
      state.gitBranch = newBranch || undefined;
      state.callbacks.forEach((cb) => cb());
    }
  });
  // A missing binary (ENOENT) or a refused spawn emits `error` with no
  // `close`; without this handler the exception escapes as an uncaught
  // crash, so treat it like a branch that simply went away.
  child.on('error', () => {
    if (state.gitBranch !== undefined) {
      state.gitBranch = undefined;
      state.callbacks.forEach((cb) => cb());
    }
  });
}

/** Watches `.git/HEAD` and refreshes the branch when it changes. */
class BranchWatcher {
  private state: BranchState;
  private watcher: FSWatcher | undefined;

  constructor(state: BranchState) {
    this.state = state;
  }

  start(): void {
    if (this.watcher) return;
    updateGitBranch(this.state);
    const headPath = join(this.state.cwd, '.git', 'HEAD');
    if (!existsSync(headPath)) return;
    try {
      this.watcher = watch(headPath, () => updateGitBranch(this.state));
      this.watcher.on('error', () => this.stop());
    } catch {
      this.watcher = undefined;
    }
  }

  stop(): void {
    this.watcher?.close();
    this.watcher = undefined;
  }
}

/**
 * Creates a footer data provider with git branch watching and extension status management.
 */
export function createFooterDataProvider(initialCwd: string): FooterDataProvider {
  const state: BranchState = { cwd: initialCwd, gitBranch: undefined, callbacks: [] };
  const branchWatcher = new BranchWatcher(state);
  const registry = createExtensionStatusRegistry();
  const counters = createCounters();
  const lists = createLists();
  return {
    getGitBranch: () => state.gitBranch,

    getExtensionStatuses: registry.getExtensionStatuses,

    setExtensionStatus: registry.setExtensionStatus,

    removeExtensionStatus: registry.removeExtensionStatus,

    clearExtensionStatuses: registry.clearExtensionStatuses,

    getAvailableProviderCount: counters.getAvailableProviderCount,

    setAvailableProviderCount: counters.setAvailableProviderCount,

    getTodos: lists.getTodos,

    setTodos: lists.setTodos,

    getSubagents: lists.getSubagents,

    setSubagents: lists.setSubagents,

    onBranchChange(callback: () => void): void {
      state.callbacks.push(callback);
      if (state.callbacks.length === 1) {
        branchWatcher.start();
      }
    },

    setCwd(newCwd: string): void {
      branchWatcher.stop();
      state.cwd = newCwd;
      branchWatcher.start();
    },

    getCwd: () => state.cwd,

    dispose(): void {
      branchWatcher.stop();
    },
  };
}

function createExtensionStatusRegistry() {
  const extensionStatuses = new Map<string, string>();
  return {
    getExtensionStatuses: (): Map<string, string> => extensionStatuses,
    setExtensionStatus: (key: string, text: string): void => {
      extensionStatuses.set(key, sanitizeStatusText(text));
    },
    removeExtensionStatus: (key: string): void => {
      extensionStatuses.delete(key);
    },
    clearExtensionStatuses: (): void => {
      extensionStatuses.clear();
    },
  };
}

function createCounters() {
  let availableProviderCount = 0;
  return {
    getAvailableProviderCount: (): number => availableProviderCount,
    setAvailableProviderCount: (count: number): void => {
      availableProviderCount = count;
    },
  };
}

function createLists() {
  let todos: TodoItem[] = [];
  let subagents: SubagentInfo[] = [];
  return {
    getTodos: (): TodoItem[] => todos,
    setTodos: (nextTodos: TodoItem[]): void => {
      todos = nextTodos;
    },
    getSubagents: (): SubagentInfo[] => subagents,
    setSubagents: (nextSubagents: SubagentInfo[]): void => {
      subagents = nextSubagents;
    },
  };
}
