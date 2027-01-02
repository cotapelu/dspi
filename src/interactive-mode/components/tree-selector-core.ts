/**
 * Tree selector core: shared constants, data types, and pure helpers.
 */
import { sliceByColumn, truncateToWidth } from '@earendil-works/pi-tui';

export const TREE_GUTTER_WIDTH = 2;
export const MIN_VISIBLE_ANCHOR_CONTENT_WIDTH = 4;
export const MAX_VISIBLE_ANCHOR_CONTENT_WIDTH = 20;
export const MIN_ANCHOR_CONTEXT_WIDTH = 2;
export const MAX_ANCHOR_CONTEXT_WIDTH = 12;
export const MAX_ERROR_LENGTH = 80;
export const TOKENS_DIVISOR = 1000;
export const MAX_CONTENT_PREVIEW = 200;
export const MAX_TOOL_ARGS_PREVIEW = 40;
export const MAX_BASH_CMD_PREVIEW = 50;
export const CONTROL_CHAR_THRESHOLD = 32;
export const DEL_CHAR_CODE = 0x7f;
export const C1_CONTROL_START = 0x80;
export const C1_CONTROL_END = 0x9f;
export const MIN_VISIBLE_LINES = 5;
export const TERMINAL_HEIGHT_DIVISOR = 2;
export const EMPTY_TREE_TIMEOUT_MS = 100;

export interface SessionTreeNode {
  entry: TreeEntry;
  children: SessionTreeNode[];
  label?: string;
  labelTimestamp?: string;
}

export interface TreeEntry {
  id: string;
  parentId?: string;
  type:
    | 'message'
    | 'custom_message'
    | 'compaction'
    | 'branch_summary'
    | 'session_info'
    | 'model_change'
    | 'thinking_level_change'
    | 'custom'
    | 'context_edit'
    | 'label'
    | 'usage';
  message?: {
    role: 'user' | 'assistant' | 'toolResult' | 'bashExecution';
    content?: unknown;
    stopReason?: string;
    errorMessage?: string;
    toolCallId?: string;
    toolName?: string;
    command?: string;
  };
  customType?: string;
  content?: string | { type: string; text: string }[];
  summary?: string;
  name?: string;
  modelId?: string;
  thinkingLevel?: string;
  replacement?: string | null;
  targetId?: string;
  label?: string;
  /** Token count before the compaction boundary (compaction entries only). */
  tokensBefore?: number;
}

/** Arguments of a tool call — free-form JSON with a few known keys. */
export interface ToolCallArgs {
  path?: string;
  file_path?: string;
  command?: string;
  pattern?: string;
  [key: string]: unknown;
}

/** The tree's filter modes, in cycle order. */
export type FilterMode = 'default' | 'no-tools' | 'user-only' | 'labeled-only' | 'all';

export const FILTER_MODES: readonly FilterMode[] = [
  'default',
  'no-tools',
  'user-only',
  'labeled-only',
  'all',
];

/** Children ordered so the branch containing the active leaf comes first. */
export function orderByActiveBranch(
  children: readonly SessionTreeNode[],
  containsActive: Map<SessionTreeNode, boolean>
): SessionTreeNode[] {
  const prioritized: SessionTreeNode[] = [];
  const rest: SessionTreeNode[] = [];
  for (const child of children) {
    if (containsActive.get(child)) prioritized.push(child);
    else rest.push(child);
  }
  return [...prioritized, ...rest];
}

/** One pending node in the flatten walk: its node plus the visual state to draw it with. */
export type StackFrame = [
  SessionTreeNode,
  number, // indent
  boolean, // justBranched
  boolean, // showConnector
  boolean, // isLast
  { position: number; show: boolean }[], // gutters
  boolean, // isVirtualRootChild
];

/** One pending node in the visible-layout walk (same shape as StackFrame). */
export type LayoutFrame = [
  string,
  number,
  boolean,
  boolean,
  boolean,
  { position: number; show: boolean }[],
  boolean,
];

/** Where a node sits visually: indent, connector, gutters, and its root status. */
export interface VisualSlot {
  indent: number;
  showConnector: boolean;
  isLast: boolean;
  gutters: { position: number; show: boolean }[];
  isVirtualRootChild: boolean;
}

export interface TreeRow {
  gutter: string;
  body: string;
  anchorCol: number;
  bodyWidth: number;
  isSelected: boolean;
}

/**
 * Render tree rows into a horizontally clipped viewport.
 *
 * The tree gutter is always kept visible. The row bodies are shifted left only
 * when the selected row's anchor (the start of its entry text after tree
 * indentation/markers) would otherwise be too far right to see useful content.
 */
export function renderHorizontalViewport(rows: TreeRow[], width: number): string[] {
  const viewportWidth = Math.max(0, width - TREE_GUTTER_WIDTH);
  const maxBodyWidth = rows.reduce((max, row) => Math.max(max, row.bodyWidth), 0);
  const maxHorizontalScroll = Math.max(0, maxBodyWidth - viewportWidth);
  const selectedRow = rows.find((row) => row.isSelected);
  // Only pan horizontally when needed to keep enough selected-row content visible after its anchor.
  let horizontalScroll = 0;
  if (selectedRow && maxHorizontalScroll > 0) {
    const minVisibleAnchorContentWidth = Math.min(
      MAX_VISIBLE_ANCHOR_CONTENT_WIDTH,
      Math.max(MIN_VISIBLE_ANCHOR_CONTENT_WIDTH, Math.floor(viewportWidth / 3))
    );
    if (selectedRow.anchorCol > viewportWidth - minVisibleAnchorContentWidth) {
      const anchorContextWidth = Math.min(
        MAX_ANCHOR_CONTEXT_WIDTH,
        Math.max(MIN_ANCHOR_CONTEXT_WIDTH, Math.floor(viewportWidth / 4))
      );
      horizontalScroll = Math.min(maxHorizontalScroll, selectedRow.anchorCol - anchorContextWidth);
    }
  }
  // Clip only the body; the fixed-width gutter remains visible as navigation context.
  return rows.map((row) => {
    const line =
      horizontalScroll > 0
        ? `${row.gutter}${sliceByColumn(row.body, horizontalScroll, viewportWidth, true)}\x1b[0m`
        : row.gutter + row.body;
    return truncateToWidth(line, width, '');
  });
}

export interface FlatNode {
  node: {
    entry: TreeEntry;
    children: SessionTreeNode[];
    label?: string;
    labelTimestamp?: string;
  };
  indent: number;
  showConnector: boolean;
  isLast: boolean;
  gutters: { position: number; show: boolean }[];
  isVirtualRootChild: boolean;
}

/** Session info name parts: title plus optional name. */
export function sessionInfoNameParts(entry: TreeEntry): string[] {
  return entry.name ? [entry.name] : [];
}

/** Context edit action: 'omit' or 'replace'. */
export function contextEditAction(entry: TreeEntry): string {
  return entry.replacement === null ? 'omit' : 'replace';
}
