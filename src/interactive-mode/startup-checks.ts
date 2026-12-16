import type { Runtime } from '../runtime/runtime.ts';
import type { TUI } from '@earendil-works/pi-tui';
import { packageVersion } from './utils/version.ts';
import { execFile } from 'node:child_process';
import { withTimeout, withRetry } from '../utils/resilience.js';
import {
  GITHUB_ACCEPT_HEADER,
  GITHUB_RELEASES_API,
  REQUIRED_STARTUP_TOOLS,
} from '../utils/constants.ts';

function execFileAsync(
  command: string,
  args: string[],
  options?: { encoding?: BufferEncoding },
): Promise<{ stdout: string; stderr: string }> {
  return withTimeout(
    withRetry(
      () =>
        new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
          execFile(
            command,
            args,
            { encoding: options?.encoding ?? 'utf8' },
            (error, stdout, stderr) => {
              if (error) reject(error);
              else resolve({ stdout, stderr });
            },
          );
        }),
      { maxAttempts: 2, baseDelayMs: 100 },
    ),
    { timeoutMs: 5000, message: `execFile '${command}' timed out` },
  );
}

export interface Release {
  version: string;
  url: string;
  publishedAt: string;
  body: string;
}

/**
 * Check for a newer release, or `undefined` when there is nothing to report.
 *
 * The signature promises `Release | undefined`, never a rejection: a release
 * check is an advisory, and a network error is indistinguishable from "no newer
 * release" as far as the caller is concerned — `runStartupChecks` awaits this
 * unguarded, so a rejection here would surface as a startup crash rather than
 * as a missing warning. Swallowing the failure is therefore the contract, not
 * sloppiness; the caller decides whether a warning row is worth showing.
 */
export async function checkForNewVersion(currentVersion: string): Promise<Release | undefined> {
  try {
    return await withTimeout(
      withRetry(
        async () => {
          const response = await fetch(GITHUB_RELEASES_API, {
            headers: {
              Accept: GITHUB_ACCEPT_HEADER,
            },
          });
          if (!response.ok) return undefined;

          const release = await response.json();
          const latestVersion =
            release.tag_name?.replace(/^v/, '') ?? release.name?.replace(/^v/, '');

          if (latestVersion && compareVersions(latestVersion, currentVersion) > 0) {
            return {
              version: latestVersion,
              url: release.html_url,
              publishedAt: release.published_at,
              body: release.body ?? '',
            };
          }
          return undefined;
        },
        { maxAttempts: 2, baseDelayMs: 1000 },
      ),
      { timeoutMs: 10000, message: 'GitHub release check timed out' },
    );
  } catch {
    // A release check that cannot reach the network has no answer to give.
    return undefined;
  }
}

function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const na = pa[i] ?? 0;
    const nb = pb[i] ?? 0;
    if (na !== nb) return na - nb;
  }
  return 0;
}

/**
 * Check tmux keyboard setup for proper key handling.
 */
export async function checkTmuxKeyboardSetup(): Promise<string | undefined> {
  // Check if running in tmux
  if (!process.env.TMUX) return undefined;

  // Check if extended keys are enabled
  try {
    const { stdout } = await execFileAsync('tmux', ['show-options', '-g', 'extended-keys'], {
      encoding: 'utf8',
    });
    if (!stdout.includes('on')) {
      return 'tmux extended-keys is not enabled. Run: tmux set -g extended-keys on';
    }
  } catch {
    // Ignore errors
  }
  return undefined;
}

/**
 * Report the tools that are absent from PATH, or `undefined` when they are
 * all present.
 *
 * The list is forward-looking: nothing in dspi shells out to `fd` or `rg`
 * today — the glob and grep tools run the ripgrep binary bundled in
 * `@vscode/ripgrep` and never consult `$PATH`. The check exists so a tool a
 * future feature does invoke is reported as a warning rather than discovered
 * as a dead feature, and so a missing tool can never take down a session that
 * started fine. Reporting, never blocking: an absent optional binary is the
 * caller's business, not a reason to exit a live TUI.
 */
export async function ensureToolsAvailable(): Promise<string | undefined> {
  const tools: readonly string[] = REQUIRED_STARTUP_TOOLS;
  const missing: string[] = [];

  for (const tool of tools) {
    try {
      await execFileAsync('which', [tool]);
    } catch {
      missing.push(tool);
    }
  }

  if (missing.length === 0) return undefined;
  return `Tools not on PATH: ${missing.join(', ')} — features that shell out to them will be unavailable. Install fd and ripgrep to enable them.`;
}

/**
 * Run all startup checks and return any warnings.
 */
export async function runStartupChecks(_ui: TUI, _runtime: Runtime): Promise<string[]> {
  const warnings: string[] = [];

  // Check for new version
  const currentVersion = packageVersion();
  const newRelease = await checkForNewVersion(currentVersion);
  if (newRelease) {
    warnings.push(`New version available: v${newRelease.version} (current: v${currentVersion})`);
  }

  // Check tmux keyboard setup
  const tmuxWarning = await checkTmuxKeyboardSetup();
  if (tmuxWarning) {
    warnings.push(tmuxWarning);
  }

  // Report absent optional tools — a warning row, never a session blocker
  const toolWarning = await ensureToolsAvailable();
  if (toolWarning) warnings.push(toolWarning);

  return warnings;
}
