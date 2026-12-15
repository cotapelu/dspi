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

/** Format token counts for compact display */
export function formatTokens(count: number): string {
  if (count < 1000) return count.toString();
  if (count < 10000) return `${(count / 1000).toFixed(1)}k`;
  if (count < 1000000) return `${Math.round(count / 1000)}k`;
  if (count < 10000000) return `${(count / 1000000).toFixed(1)}M`;
  return `${Math.round(count / 1000000)}M`;
}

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

/**
 * Creates a footer data provider with git branch watching and extension status management.
 */
export function createFooterDataProvider(initialCwd: string): FooterDataProvider {
  let cwd = initialCwd;
  let gitBranch: string | undefined;
  let branchChangeCallbacks: (() => void)[] = [];
  const extensionStatuses = new Map<string, string>();
  let availableProviderCount = 0;
  let todos: TodoItem[] = [];
  let subagents: SubagentInfo[] = [];

  /** Update git branch and notify listeners */
  function updateGitBranch(): void {
    const child = spawn('git', ['branch', '--show-current'], {
      cwd,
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
      if (newBranch && newBranch !== gitBranch) {
        gitBranch = newBranch;
        branchChangeCallbacks.forEach((cb) => cb());
      } else if (!newBranch && gitBranch) {
        gitBranch = undefined;
        branchChangeCallbacks.forEach((cb) => cb());
      }
    });
    // A missing binary (ENOENT) or a refused spawn emits `error` with no
    // `close`; without this handler the exception escapes as an uncaught
    // crash, so treat it like a branch that simply went away.
    child.on('error', () => {
      if (gitBranch !== undefined) {
        gitBranch = undefined;
        branchChangeCallbacks.forEach((cb) => cb());
      }
    });
  }

  /** Start watching for git branch changes */
  let branchWatcher: FSWatcher | undefined;
  function startBranchWatcher(): void {
    if (branchWatcher) return;
    updateGitBranch();
    const headPath = join(cwd, '.git', 'HEAD');
    if (!existsSync(headPath)) return;
    try {
      branchWatcher = watch(headPath, () => updateGitBranch());
      branchWatcher.on('error', () => {
        branchWatcher?.close();
        branchWatcher = undefined;
      });
    } catch {
      branchWatcher = undefined;
    }
  }

  return {
    getGitBranch(): string | undefined {
      return gitBranch;
    },

    getExtensionStatuses(): Map<string, string> {
      return extensionStatuses;
    },

    setExtensionStatus(key: string, text: string): void {
      extensionStatuses.set(key, sanitizeStatusText(text));
    },

    removeExtensionStatus(key: string): void {
      extensionStatuses.delete(key);
    },

    clearExtensionStatuses(): void {
      extensionStatuses.clear();
    },

    getAvailableProviderCount(): number {
      return availableProviderCount;
    },

    setAvailableProviderCount(count: number): void {
      availableProviderCount = count;
    },

    getTodos(): TodoItem[] {
      return todos;
    },

    setTodos(nextTodos: TodoItem[]): void {
      todos = nextTodos;
    },

    getSubagents(): SubagentInfo[] {
      return subagents;
    },

    setSubagents(nextSubagents: SubagentInfo[]): void {
      subagents = nextSubagents;
    },

    onBranchChange(callback: () => void): void {
      branchChangeCallbacks.push(callback);
      if (branchChangeCallbacks.length === 1) {
        startBranchWatcher();
      }
    },

    setCwd(newCwd: string): void {
      branchWatcher?.close();
      branchWatcher = undefined;
      cwd = newCwd;
      startBranchWatcher();
    },

    getCwd(): string {
      return cwd;
    },

    dispose(): void {
      branchWatcher?.close();
      branchWatcher = undefined;
    },
  };
}
