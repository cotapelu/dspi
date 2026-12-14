import type { Runtime } from '../runtime/runtime.ts';
import type { TUI } from '@earendil-works/pi-tui';
import { packageVersion } from './utils/version.ts';
import { execFile } from 'node:child_process';
import { withTimeout, withRetry } from '../utils/resilience.js';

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
          const response = await fetch(
            'https://api.github.com/repos/deepseek-ai/dspi/releases/latest',
            {
              headers: {
                Accept: 'application/vnd.github.v3+json',
              },
            },
          );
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
 * Check for package updates by comparing with npm registry.
 * This is a placeholder - in production it would check npm registry.
 */
export async function checkForPackageUpdates(): Promise<string[]> {
  // Placeholder - would check npm registry for updates to dependencies
  return [];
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
 * Ensure required tools are available (fd, rg, etc.).
 */
export async function ensureToolsAvailable(ui: TUI): Promise<void> {
  const tools = ['fd', 'rg'];
  const missing: string[] = [];

  for (const tool of tools) {
    try {
      await execFileAsync('which', [tool]);
    } catch {
      missing.push(tool);
    }
  }

  if (missing.length > 0) {
    ui.stop();
    console.error(`Missing required tools: ${missing.join(', ')}`);
    console.error('Please install them and try again.');
    process.exit(1);
  }
}

/**
 * Run all startup checks and return any warnings.
 */
export async function runStartupChecks(ui: TUI, _runtime: Runtime): Promise<string[]> {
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

  // Check for package updates
  const updates = await checkForPackageUpdates();
  if (updates.length > 0) {
    warnings.push(`Package updates available: ${updates.join(', ')}`);
  }

  // Ensure tools available
  await ensureToolsAvailable(ui);

  return warnings;
}
