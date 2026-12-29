import type { ToolOutput } from '../runtime-events.ts';

/** Tool lifecycle state */
export type ToolState = 'calling' | 'running' | 'success' | 'error' | 'truncated';

/** A tool call's settled output: the ToolOutput union's result/error variant. */
export type ToolResultOutput = Extract<ToolOutput, { kind: 'result' | 'error' }>;

/** Image display settings, threaded from uiSettings. */
export interface ImageDisplaySettings {
  showImages: boolean;
  blockImages: boolean;
  autoResizeImages: boolean;
  imageWidthCells: number;
}

/** Tool call arguments, loosely typed for safe extraction. */
export interface ToolArgs {
  file_path?: string;
  filePath?: string;
  path?: string;
  offset?: number | string;
  limit?: number | string;
  command?: string;
  pattern?: string;
  old_string?: string;
  new_string?: string;
  replace_all?: boolean;
  sandbox_permissions?: string;
  justification?: string;
  [key: string]: unknown;
}

interface ReadMeta {
  totalLines?: number;
  offset?: number;
  lines?: Array<{ number: number; text: string }>;
  truncated?: boolean;
}

interface WriteMeta {
  operation?: 'create' | 'update';
  path?: string;
  before?: string | null;
  after?: string;
}

interface EditMeta {
  diffs?: DiffItem[];
}

interface GrepMeta {
  items?: GrepMatch[];
  truncated?: boolean;
}

interface GlobFindMeta {
  matches?: string[];
}

interface LsMeta {
  dirs?: string[];
  files?: string[];
}

interface BashMeta {
  exitCode?: number;
}

/** One edit diff entry produced by the edit tool's meta. */
export interface DiffItem {
  path?: string;
  oldText?: string | null;
  newText?: string;
}

/** One grep match entry produced by the grep tool's meta. */
export interface GrepMatch {
  path: string;
  lineNumber: number;
  line: string;
  lines?: string;
}

export type ToolMeta =
  | ReadMeta
  | WriteMeta
  | EditMeta
  | GrepMeta
  | GlobFindMeta
  | LsMeta
  | BashMeta
  | Record<string, unknown>;
