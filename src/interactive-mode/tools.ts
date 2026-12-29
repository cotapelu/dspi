/**
 * Tool rows and tool log — re-exported from split modules.
 *
 * Original `tools.ts` (819 lines) split into:
 *  - tools-types.ts      — shared types/interfaces
 *  - tools-helpers.ts    — target, findTargetKey, baseLabel, formatBytes, …
 *  - tools-row.ts        — ToolRow component
 *  - tools-log.ts        — ToolLog call registry
 */

export type {
  ToolState,
  ToolResultOutput,
  ImageDisplaySettings,
  ToolArgs,
  DiffItem,
  GrepMatch,
  ToolMeta,
} from './tools-types.ts';
export type { ToolEntry } from './tools-row.ts';
export {
  target,
  findTargetKey,
  baseLabel,
  getStringArg,
  fileArg,
  readTarget,
  grepTarget,
  formatBytes,
} from './tools-helpers.ts';
export { ToolRow } from './tools-row.ts';
export { ToolLog } from './tools-log.ts';
