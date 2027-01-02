import { safeText } from './theme.ts';
import type { ToolArgs } from './tools-types.ts';

function target(argumentsText: string): string {
  try {
    const args: unknown = JSON.parse(argumentsText);
    if (args && typeof args === 'object') {
      return findTargetKey(args);
    }
  } catch {
    /* Partial or non-JSON tool arguments have no target preview. */
  }
  return '';
}

function findTargetKey(args: unknown): string {
  for (const key of ['path', 'file_path', 'filePath', 'command', 'pattern', 'query', 'url']) {
    const value: unknown = Reflect.get(args as Record<string, unknown>, key);
    if (typeof value === 'string') return safeText(value).split('\n')[0]!.trim();
  }
  return '';
}

function baseLabel(summary: string): string {
  const match = /^([·✓✗⚠⟳])\s+([\s\S]*)$/.exec(summary);
  const body = match?.[2] ?? summary;
  const suffixAt = body.indexOf(' — ');
  return suffixAt >= 0 ? body.slice(0, suffixAt) : body;
}

/** Safely extract string value from ToolArgs */
function getStringArg(args: ToolArgs | undefined, key: string): string {
  if (!args) return '';
  const val = args[key];
  return typeof val === 'string' ? val : '';
}

function fileArg(args: ToolArgs | undefined): string {
  return (
    getStringArg(args, 'file_path') ||
    getStringArg(args, 'filePath') ||
    getStringArg(args, 'path') ||
    ''
  );
}

function readTarget(args: ToolArgs | undefined): string {
  const path = fileArg(args);
  const offset = getStringArg(args, 'offset') ? Number(getStringArg(args, 'offset')) : 1;
  const limit = getStringArg(args, 'limit') ? Number(getStringArg(args, 'limit')) : 0;
  if (path && limit > 0) return `${path}:${offset}-${offset + limit - 1}`;
  return path ? `${path}:${offset}-` : '';
}

function grepTarget(args: ToolArgs | undefined): string {
  const pattern = getStringArg(args, 'pattern');
  const path = getStringArg(args, 'path');
  return path ? `"${pattern}" ${path}` : `"${pattern}"`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

export {
  target,
  findTargetKey,
  baseLabel,
  getStringArg,
  fileArg,
  readTarget,
  grepTarget,
  formatBytes,
};
