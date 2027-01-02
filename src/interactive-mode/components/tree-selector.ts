/**
 * Tree Selector Component
 *
 * Tree view sessions with navigation, folding, filtering, labeling, horizontal scroll, anchor-based viewport.
 * Ported from pi-coding-agent's TreeSelectorComponent.
 */

import {
  Container,
  Input,
  Spacer,
  Text,
  sliceByColumn,
  truncateToWidth,
  visibleWidth,
  wrapTextWithAnsi,
  type Keybindings,
} from '@earendil-works/pi-tui';
import { theme } from '../theme/theme.ts';
import { DynamicBorder as DynamicBorderComponent } from './dynamic-border.ts';
import { formatKeyText, keyHint } from '../keybinding-hints.ts';
import { getAppKeybindings } from '../keybindings.ts';

const TREE_GUTTER_WIDTH = 2;
const MIN_VISIBLE_ANCHOR_CONTENT_WIDTH = 4;
const MAX_VISIBLE_ANCHOR_CONTENT_WIDTH = 20;
const MIN_ANCHOR_CONTEXT_WIDTH = 2;
const MAX_ANCHOR_CONTEXT_WIDTH = 12;
const MAX_ERROR_LENGTH = 80;
const TOKENS_DIVISOR = 1000;
const MAX_CONTENT_PREVIEW = 200;
const MAX_TOOL_ARGS_PREVIEW = 40;
const MAX_BASH_CMD_PREVIEW = 50;
const CONTROL_CHAR_THRESHOLD = 32;
const DEL_CHAR_CODE = 0x7f;
const C1_CONTROL_START = 0x80;
const C1_CONTROL_END = 0x9f;
const MIN_VISIBLE_LINES = 5;
const TERMINAL_HEIGHT_DIVISOR = 2;
const EMPTY_TREE_TIMEOUT_MS = 100;

interface SessionTreeNode {
  entry: TreeEntry;
  children: SessionTreeNode[];
  label?: string;
  labelTimestamp?: string;
}

interface TreeEntry {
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
interface ToolCallArgs {
  path?: string;
  file_path?: string;
  command?: string;
  pattern?: string;
  [key: string]: unknown;
}

/** The tree's filter modes, in cycle order. */
type FilterMode = 'default' | 'no-tools' | 'user-only' | 'labeled-only' | 'all';

const FILTER_MODES: readonly FilterMode[] = [
  'default',
  'no-tools',
  'user-only',
  'labeled-only',
  'all',
];

/** Children ordered so the branch containing the active leaf comes first. */
function orderByActiveBranch(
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
type StackFrame = [
  SessionTreeNode,
  number, // indent
  boolean, // justBranched
  boolean, // showConnector
  boolean, // isLast
  { position: number; show: boolean }[], // gutters
  boolean, // isVirtualRootChild
];

/** One pending node in the visible-layout walk (same shape as StackFrame). */
type LayoutFrame = [
  string,
  number,
  boolean,
  boolean,
  boolean,
  { position: number; show: boolean }[],
  boolean,
];

/** Where a node sits visually: indent, connector, gutters, and its root status. */
interface VisualSlot {
  indent: number;
  showConnector: boolean;
  isLast: boolean;
  gutters: { position: number; show: boolean }[];
  isVirtualRootChild: boolean;
}

interface TreeRow {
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
function renderHorizontalViewport(rows: TreeRow[], width: number): string[] {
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

interface FlatNode {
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
function sessionInfoNameParts(entry: TreeEntry): string[] {
  return entry.name ? [entry.name] : [];
}

/** Context edit action: 'omit' or 'replace'. */
function contextEditAction(entry: TreeEntry): string {
  return entry.replacement === null ? 'omit' : 'replace';
}

class TreeList {
  flatNodes: FlatNode[] = [];
  filteredNodes: FlatNode[] = [];
  selectedIndex = 0;
  currentLeafId: string | null;
  maxVisibleLines: number;
  filterMode: FilterMode = 'default';
  searchQuery = '';
  toolCallMap = new Map<string, { name: string; arguments: ToolCallArgs }>();
  multipleRoots = false;
  showLabelTimestamps = false;
  activePathIds = new Set<string>();
  visibleParentMap = new Map<string, string | null>();
  visibleChildrenMap = new Map<string | null, string[]>();
  lastSelectedId: string | null = null;
  foldedNodes = new Set<string>();
  onSelect?: (entryId: string) => void;
  onCancel?: () => void;
  onCopy?: (text: string | undefined) => void;
  onLabelEdit?: (entryId: string, currentLabel: string | undefined) => void;

  constructor(
    tree: SessionTreeNode[],
    currentLeafId: string | null,
    maxVisibleLines: number,
    initialSelectedId: string | undefined,
    initialFilterMode?: FilterMode
  ) {
    this.currentLeafId = currentLeafId;
    this.maxVisibleLines = maxVisibleLines;
    this.filterMode = initialFilterMode ?? 'default';
    this.multipleRoots = tree.length > 1;
    this.flatNodes = this.flattenTree(tree);
    this.buildActivePath();
    this.applyFilter();
    // Start with initialSelectedId if provided, otherwise current leaf
    const targetId = initialSelectedId ?? currentLeafId;
    this.selectedIndex = this.findNearestVisibleIndex(targetId);
    this.lastSelectedId = this.filteredNodes[this.selectedIndex]?.node.entry.id ?? null;
  }

  /**
   * Find the index of the nearest visible entry, walking up the parent chain if needed.
   * Returns the index in filteredNodes, or the last index as fallback.
   */
  findNearestVisibleIndex(entryId: string | null | undefined): number {
    if (this.filteredNodes.length === 0) return 0;
    // Build a map for parent lookup
    const entryMap = new Map<string, FlatNode>();
    for (const flatNode of this.flatNodes) {
      entryMap.set(flatNode.node.entry.id, flatNode);
    }
    // Build a map of visible entry IDs to their indices in filteredNodes
    const visibleIdToIndex = new Map(this.filteredNodes.map((node, i) => [node.node.entry.id, i]));
    // Walk from entryId up to root, looking for a visible entry
    let currentId: string | null = entryId ?? null;
    while (currentId !== null) {
      const index = visibleIdToIndex.get(currentId);
      if (index !== undefined) return index;
      const node = entryMap.get(currentId);
      if (!node) break;
      currentId = node.node.entry.parentId ?? null;
    }
    // Fallback: last visible entry
    return this.filteredNodes.length - 1;
  }

  /** Build the set of entry IDs on the path from root to current leaf */
  buildActivePath(): void {
    this.activePathIds.clear();
    if (!this.currentLeafId) return;
    // Build a map of id -> entry for parent lookup
    const entryMap = new Map<string, FlatNode>();
    for (const flatNode of this.flatNodes) {
      entryMap.set(flatNode.node.entry.id, flatNode);
    }
    // Walk from leaf to root
    let currentId: string | null = this.currentLeafId;
    while (currentId) {
      this.activePathIds.add(currentId);
      const node = entryMap.get(currentId);
      if (!node) break;
      currentId = node.node.entry.parentId ?? null;
    }
  }

  flattenTree(roots: SessionTreeNode[]): FlatNode[] {
    const result: FlatNode[] = [];
    this.toolCallMap.clear();
    type StackFrame = [
      SessionTreeNode,
      number,
      boolean,
      boolean,
      boolean,
      { position: number; show: boolean }[],
      boolean,
    ];
    const stack: StackFrame[] = [];
    // Determine which subtrees contain the active leaf (to sort current branch
    // first). Iterative post-order: a recursive walk overflows on deep chains.
    const containsActive = this.computeActiveBranches(roots);
    // Add roots in reverse order, prioritizing the one containing the active
    // leaf. If multiple roots, treat them as children of a virtual root that
    // branches.
    const multipleRoots = roots.length > 1;
    const orderedRoots = [...roots].sort(
      (a, b) => Number(containsActive.get(b)) - Number(containsActive.get(a))
    );
    for (let i = orderedRoots.length - 1; i >= 0; i--) {
      const isLast = i === orderedRoots.length - 1;
      stack.push([
        orderedRoots[i]!,
        multipleRoots ? 1 : 0,
        multipleRoots,
        multipleRoots,
        isLast,
        [],
        multipleRoots,
      ]);
    }
    while (stack.length > 0) {
      const frame = stack.pop()!;
      const [node, indent, _justBranched, showConnector, isLast, gutters, isVirtualRootChild] =
        frame;
      void _justBranched;
      this.collectToolCallsIntoMap(node.entry);
      result.push({ node, indent, showConnector, isLast, gutters, isVirtualRootChild });
      this.seedChildStack(stack, frame, containsActive, multipleRoots);
    }
    return result;
  }

  /** Which nodes contain the active leaf, children decided before parents. */
  private computeActiveBranches(roots: SessionTreeNode[]): Map<SessionTreeNode, boolean> {
    const containsActive = new Map<SessionTreeNode, boolean>();
    const leafId = this.currentLeafId;
    const allNodes: SessionTreeNode[] = [];
    const preOrderStack = [...roots];
    while (preOrderStack.length > 0) {
      const node = preOrderStack.pop()!;
      allNodes.push(node);
      // Push children in reverse so they're processed left-to-right
      for (let i = node.children.length - 1; i >= 0; i--) {
        preOrderStack.push(node.children[i]!);
      }
    }
    // Process in reverse (post-order): children before parents
    for (let i = allNodes.length - 1; i >= 0; i--) {
      const node = allNodes[i]!;
      let has = leafId !== null && node.entry.id === leafId;
      for (const child of node.children) {
        if (containsActive.get(child)) {
          has = true;
        }
      }
      containsActive.set(node, has);
    }
    return containsActive;
  }

  /** Extract the tool calls of one assistant entry for later label lookup. */
  private collectToolCallsIntoMap(entry: SessionTreeNode['entry']): void {
    if (entry.type !== 'message' || entry.message?.role !== 'assistant') return;
    const content = entry.message.content;
    if (!Array.isArray(content)) return;
    for (const block of content) {
      if (
        typeof block === 'object' &&
        block !== null &&
        'type' in block &&
        block.type === 'toolCall'
      ) {
        const tc = block as { id: string; name: string; arguments: ToolCallArgs };
        this.toolCallMap.set(tc.id, { name: tc.name, arguments: tc.arguments });
      }
    }
  }

  /** Push one node's children, ordered so the active branch comes first. */
  private seedChildStack(
    stack: StackFrame[],
    frame: StackFrame,
    containsActive: Map<SessionTreeNode, boolean>,
    multipleRoots: boolean
  ): void {
    const [node, indent, justBranched, showConnector, isLast, gutters, isVirtualRootChild] = frame;
    const orderedChildren = orderByActiveBranch(node.children, containsActive);
    const multipleChildren = orderedChildren.length > 1;
    const childIndent = this.childIndentFor(indent, multipleChildren, justBranched);
    const childGutters = this.childGuttersFor(
      gutters,
      showConnector,
      isVirtualRootChild,
      isLast,
      indent,
      multipleRoots
    );
    // Add children in reverse order
    for (let i = orderedChildren.length - 1; i >= 0; i--) {
      const childIsLast = i === orderedChildren.length - 1;
      stack.push([
        orderedChildren[i]!,
        childIndent,
        multipleChildren,
        multipleChildren,
        childIsLast,
        childGutters,
        false,
      ]);
    }
  }

  /**
   * The children's indent: branches and the first generation after one indent
   * (+1 for visual grouping), a single-child chain stays flat.
   */
  private childIndentFor(indent: number, multipleChildren: boolean, justBranched: boolean): number {
    if (multipleChildren) return indent + 1;
    if (justBranched && indent > 0) return indent + 1;
    return indent;
  }

  /**
   * The gutter entries descendants inherit: a node that showed a connector adds
   * one at the connector's position (displayIndent - 1), suppressed for virtual
   * root children.
   */
  private childGuttersFor(
    gutters: { position: number; show: boolean }[],
    showConnector: boolean,
    isVirtualRootChild: boolean,
    isLast: boolean,
    indent: number,
    multipleRoots: boolean
  ): { position: number; show: boolean }[] {
    const connectorDisplayed = showConnector && !isVirtualRootChild;
    if (!connectorDisplayed) return gutters;
    const currentDisplayIndent = multipleRoots ? Math.max(0, indent - 1) : indent;
    const connectorPosition = Math.max(0, currentDisplayIndent - 1);
    return [...gutters, { position: connectorPosition, show: !isLast }];
  }

  applyFilter(): void {
    // Update lastSelectedId only when we have a valid selection (non-empty list)
    // This preserves the selection when switching through empty filter results
    if (this.filteredNodes.length > 0) {
      this.lastSelectedId =
        this.filteredNodes[this.selectedIndex]?.node.entry.id ?? this.lastSelectedId;
    }
    const searchTokens = this.searchQuery.toLowerCase().split(/\s+/).filter(Boolean);
    this.filteredNodes = this.flatNodes.filter((flatNode) =>
      this.passesTreeFilter(flatNode, searchTokens)
    );
    // Filter out descendants of folded nodes.
    if (this.foldedNodes.size > 0) {
      const skipSet = this.descendantsOfFolded();
      this.filteredNodes = this.filteredNodes.filter(
        (flatNode) => !skipSet.has(flatNode.node.entry.id)
      );
    }
    // Recalculate visual structure (indent, connectors, gutters) based on visible tree
    this.recalculateVisualStructure();
    this.restoreSelectionAfterFilter();
  }

  /** Whether one node survives the current filter mode and search tokens. */
  private passesTreeFilter(flatNode: FlatNode, searchTokens: string[]): boolean {
    const entry = flatNode.node.entry;
    if (this.isUsageEntry(entry)) return false;
    if (this.shouldHideAssistantMessage(flatNode)) return false;
    if (!this.passesFilterMode(flatNode, entry)) return false;
    // Apply search filter
    if (searchTokens.length > 0) {
      const nodeText = this.getSearchableText(flatNode.node).toLowerCase();
      return searchTokens.every((token) => nodeText.includes(token));
    }
    return true;
  }

  /** `usage` entries are never shown in the tree. */
  private isUsageEntry(entry: TreeEntry): boolean {
    return entry.type === 'usage';
  }

  /** Hide assistant messages that carry only tool calls (no text), unless they
   *  are an error/aborted message or the current leaf (active position stays visible). */
  private shouldHideAssistantMessage(flatNode: FlatNode): boolean {
    const entry = flatNode.node.entry;
    if (entry.type !== 'message' || entry.message?.role !== 'assistant') return false;
    if (entry.id === this.currentLeafId) return false;
    const msg = entry.message;
    const hasText = this.hasTextContent(msg.content);
    const isErrorOrAborted =
      msg.stopReason && msg.stopReason !== 'stop' && msg.stopReason !== 'toolUse';
    return !hasText && !isErrorOrAborted;
  }

  /** Whether one entry type is a settings/bookkeeping entry hidden in default view. */
  private isSettingsEntry(entry: TreeEntry): boolean {
    return (
      entry.type === 'label' ||
      entry.type === 'context_edit' ||
      entry.type === 'custom' ||
      entry.type === 'model_change' ||
      entry.type === 'thinking_level_change' ||
      entry.type === 'session_info'
    );
  }

  /** The filter-mode verdict for one entry (default hides settings/bookkeeping). */
  private passesFilterMode(flatNode: FlatNode, entry: FlatNode['node']['entry']): boolean {
    const isSettings = this.isSettingsEntry(entry);
    switch (this.filterMode) {
      case 'user-only':
        // Just user messages
        return entry.type === 'message' && entry.message?.role === 'user';
      case 'no-tools':
        // Default minus tool results
        return !isSettings && !(entry.type === 'message' && entry.message?.role === 'toolResult');
      case 'labeled-only':
        // Just labeled entries
        return flatNode.node.label !== undefined;
      case 'all':
        // Show everything
        return true;
      default:
        // Default mode: hide settings/bookkeeping entries
        return !isSettings;
    }
  }

  /** Every hidden-under-a-fold entry id, transitively. */
  private descendantsOfFolded(): Set<string> {
    const skipSet = new Set<string>();
    for (const flatNode of this.flatNodes) {
      const { id, parentId } = flatNode.node.entry;
      if (
        parentId !== null &&
        parentId !== undefined &&
        (this.foldedNodes.has(parentId) || skipSet.has(parentId))
      ) {
        skipSet.add(id);
      }
    }
    return skipSet;
  }

  /**
   * Keep the cursor on the same node after a re-filter, walking to the nearest
   * visible ancestor when it hid, and clamping when the list shrank past it.
   */
  private restoreSelectionAfterFilter(): void {
    if (this.lastSelectedId) {
      this.selectedIndex = this.findNearestVisibleIndex(this.lastSelectedId);
    } else if (this.selectedIndex >= this.filteredNodes.length) {
      // Clamp index if out of bounds
      this.selectedIndex = Math.max(0, this.filteredNodes.length - 1);
    }
    // Update lastSelectedId to the actual selection (may have changed due to parent walk)
    if (this.filteredNodes.length > 0) {
      this.lastSelectedId =
        this.filteredNodes[this.selectedIndex]?.node.entry.id ?? this.lastSelectedId;
    }
  }

  /**
   * Recompute indentation/connectors for the filtered view
   *
   * Filtering can hide intermediate entries; descendants attach to the nearest visible ancestor.
   * Keep indentation semantics aligned with flattenTree() so single-child chains don't drift right.
   */
  recalculateVisualStructure(): void {
    if (this.filteredNodes.length === 0) return;
    const { visibleParent, visibleChildren } = this.buildVisibleTree();
    this.multipleRoots = (visibleChildren.get(null) ?? []).length > 1;
    const filteredNodeMap = new Map<string, FlatNode>();
    for (const flatNode of this.filteredNodes)
      filteredNodeMap.set(flatNode.node.entry.id, flatNode);
    for (const [nodeId, visual] of this.walkVisibleLayout(visibleChildren)) {
      const flatNode = filteredNodeMap.get(nodeId);
      if (!flatNode) continue;
      Object.assign(flatNode, visual);
    }
    // Store visible tree maps for ancestor/descendant lookups in navigation
    this.visibleParentMap = visibleParent;
    this.visibleChildrenMap = visibleChildren;
  }

  /**
   * The visible tree: each node's nearest visible ancestor, and each parent's
   * visible children in filtered order. Hidden nodes re-parent onto the
   * closest visible ancestor, so the drawn tree never shows a gap.
   */
  private buildVisibleTree(): {
    visibleParent: Map<string, string | null>;
    visibleChildren: Map<string | null, string[]>;
  } {
    const visibleIds = new Set(this.filteredNodes.map((n) => n.node.entry.id));
    // Build entry map for efficient parent lookup (using full tree)
    const entryMap = new Map<string, FlatNode>();
    for (const flatNode of this.flatNodes) entryMap.set(flatNode.node.entry.id, flatNode);
    // Find nearest visible ancestor for a node
    const findVisibleAncestor = (nodeId: string): string | null => {
      let currentId = entryMap.get(nodeId)?.node.entry.parentId ?? null;
      while (currentId !== null) {
        if (visibleIds.has(currentId)) return currentId;
        currentId = entryMap.get(currentId)?.node.entry.parentId ?? null;
      }
      return null;
    };
    // - visibleParent: nodeId → nearest visible ancestor (or null for roots)
    // - visibleChildren: parentId → list of visible children (in filteredNodes order)
    const visibleParent = new Map<string, string | null>();
    const visibleChildren = new Map<string | null, string[]>();
    visibleChildren.set(null, []); // root-level nodes
    for (const flatNode of this.filteredNodes) {
      const nodeId = flatNode.node.entry.id;
      const ancestorId = findVisibleAncestor(nodeId);
      visibleParent.set(nodeId, ancestorId);
      if (!visibleChildren.has(ancestorId)) visibleChildren.set(ancestorId, []);
      visibleChildren.get(ancestorId)!.push(nodeId);
    }
    return { visibleParent, visibleChildren };
  }

  /** The visible roots as the initial layout stack, in reverse (stack = forward order). */
  private seedVisibleRoots(visibleRootIds: string[]): LayoutFrame[] {
    const stack: LayoutFrame[] = [];
    // Add visible roots in reverse order so a stack pops them in forward order
    for (let i = visibleRootIds.length - 1; i >= 0; i--) {
      const isLast = i === visibleRootIds.length - 1;
      const roots = this.multipleRoots;
      stack.push([visibleRootIds[i]!, roots ? 1 : 0, roots, roots, isLast, [], roots]);
    }
    return stack;
  }

  /** Assign each visible node its indent/connector/gutter slot, depth-first. */
  private walkVisibleLayout(
    visibleChildren: Map<string | null, string[]>
  ): Map<string, VisualSlot> {
    const layout = new Map<string, VisualSlot>();
    const stack: LayoutFrame[] = this.seedVisibleRoots(visibleChildren.get(null) ?? []);
    while (stack.length > 0) {
      const [nodeId, indent, justBranched, showConnector, isLast, gutters, isVirtualRootChild] =
        stack.pop()!;
      // Update this node's visual properties
      layout.set(nodeId, { indent, showConnector, isLast, gutters, isVirtualRootChild });
      const children = visibleChildren.get(nodeId) || [];
      const multipleChildren = children.length > 1;
      // Child indent and gutters follow the same rules as flattenTree().
      const childIndent = this.childIndentFor(indent, multipleChildren, justBranched);
      const childGutters = this.childGuttersFor(
        gutters,
        showConnector,
        isVirtualRootChild,
        isLast,
        indent,
        this.multipleRoots
      );
      // Add children in reverse order (to process in forward order via stack)
      for (let i = children.length - 1; i >= 0; i--) {
        const childIsLast = i === children.length - 1;
        stack.push([
          children[i]!,
          childIndent,
          multipleChildren,
          multipleChildren,
          childIsLast,
          childGutters,
          false,
        ]);
      }
    }
    return layout;
  }

  /** Get searchable text content from a node */
  getSearchableText(node: { entry: TreeEntry; label?: string }): string {
    const entry = node.entry;
    const parts: string[] = [];
    if (node.label) parts.push(node.label);
    switch (entry.type) {
      case 'message':
        parts.push(...this.messageSearchParts(entry.message!));
        break;
      case 'custom_message':
        parts.push(entry.customType!, ...this.customMessageSearchParts(entry));
        break;
      case 'compaction':
        parts.push('compaction');
        break;
      case 'branch_summary':
        parts.push('branch summary', entry.summary!);
        break;
      case 'model_change':
        parts.push('model', entry.modelId!);
        break;
      case 'thinking_level_change':
        parts.push('thinking', entry.thinkingLevel!);
        break;
      case 'custom':
        parts.push('custom', entry.customType!);
        break;
      case 'context_edit':
        parts.push('context edit', contextEditAction(entry), entry.targetId!);
        break;
      case 'label':
        parts.push('label', entry.label ?? '');
        break;
      case 'session_info':
        parts.push('title', ...sessionInfoNameParts(entry));
        break;
    }
    return parts.join(' ');
  }

  /** What a message entry is searchable by: its role, content, and bash command. */
  private messageSearchParts(msg: NonNullable<TreeEntry['message']>): string[] {
    const parts: string[] = [msg.role];
    if ('content' in msg && msg.content) parts.push(this.extractContent(msg.content));
    if (msg.role === 'bashExecution' && msg.command) parts.push(msg.command);
    return parts;
  }

  /** What a custom message entry is searchable by: its stored content. */
  private customMessageSearchParts(entry: TreeEntry): string[] {
    if (typeof entry.content === 'string') return [entry.content];
    return [this.extractContent(entry.content!)];
  }

  invalidate(): void {}

  getSearchQuery(): string {
    return this.searchQuery;
  }

  getSelectedNode(): { entry: TreeEntry; label?: string } | undefined {
    return this.filteredNodes[this.selectedIndex]?.node;
  }

  copySelected(): void {
    const node = this.getSelectedNode();
    this.onCopy?.(node ? this.getEntryCopyText(node) : undefined);
  }

  updateNodeLabel(entryId: string, label: string | undefined, labelTimestamp?: string): void {
    for (const flatNode of this.flatNodes) {
      if (flatNode.node.entry.id === entryId) {
        flatNode.node.label = label;
        flatNode.node.labelTimestamp = label
          ? (labelTimestamp ?? new Date().toISOString())
          : undefined;
        break;
      }
    }
  }

  getStatusLabels(): string {
    let labels = '';
    switch (this.filterMode) {
      case 'no-tools':
        labels += ' [no-tools]';
        break;
      case 'user-only':
        labels += ' [user]';
        break;
      case 'labeled-only':
        labels += ' [labeled]';
        break;
      case 'all':
        labels += ' [all]';
        break;
    }
    if (this.showLabelTimestamps) {
      labels += ' [+label time]';
    }
    return labels;
  }

  render(width: number): string[] {
    const lines: string[] = [];
    if (this.filteredNodes.length === 0) {
      lines.push(truncateToWidth(theme.fg('muted', '  No entries found'), width));
      lines.push(truncateToWidth(theme.fg('muted', `  (0/0)${this.getStatusLabels()}`), width));
      return lines;
    }
    // The visible window keeps the selection roughly centered.
    const { startIndex, endIndex } = this.visibleWindow();
    const renderedRows: TreeRow[] = [];
    for (let i = startIndex; i < endIndex; i++) {
      renderedRows.push(this.renderTreeRow(this.filteredNodes[i]!, i === this.selectedIndex));
    }
    lines.push(...renderHorizontalViewport(renderedRows, width));
    lines.push(
      truncateToWidth(
        theme.fg(
          'muted',
          `  (${this.selectedIndex + 1}/${this.filteredNodes.length})${this.getStatusLabels()}`
        ),
        width
      )
    );
    return lines;
  }

  /** The index range on screen: the selection centered, clamped to the list. */
  private visibleWindow(): { startIndex: number; endIndex: number } {
    const startIndex = Math.max(
      0,
      Math.min(
        this.selectedIndex - Math.floor(this.maxVisibleLines / 2),
        this.filteredNodes.length - this.maxVisibleLines
      )
    );
    return {
      startIndex,
      endIndex: Math.min(startIndex + this.maxVisibleLines, this.filteredNodes.length),
    };
  }

  /** One tree row: gutter, tree prefix, markers, label, and the entry's text. */
  private renderTreeRow(flatNode: FlatNode, isSelected: boolean): TreeRow {
    const entry = flatNode.node.entry;
    const cursor = this.renderCursor(isSelected);
    const prefix = this.buildTreePrefix(flatNode);
    const isFolded = this.foldedNodes.has(entry.id);
    const showsFoldInConnector = flatNode.showConnector && !flatNode.isVirtualRootChild;
    const foldMarker = this.renderFoldMarker(isFolded, showsFoldInConnector);
    const pathMarker = this.renderPathMarker(entry.id);
    const label = this.renderLabel(flatNode);
    const labelTimestamp = this.renderLabelTimestamp(flatNode);
    const content = this.getEntryDisplayText(flatNode.node, isSelected);
    const prefixPart = theme.fg('dim', prefix) + foldMarker + pathMarker;
    let gutter = cursor;
    let body = prefixPart + label + labelTimestamp + content;
    if (isSelected) {
      gutter = theme.bg('selectedBg', gutter);
      body = theme.bg('selectedBg', body);
    }
    return {
      gutter,
      body,
      anchorCol: visibleWidth(prefixPart),
      bodyWidth: visibleWidth(body),
      isSelected,
    };
  }

  /** Cursor marker for the selected row. */
  private renderCursor(isSelected: boolean): string {
    return isSelected ? theme.fg('accent', '› ') : '  ';
  }

  /** Fold marker: shown when node is folded and connector doesn't already carry it. */
  private renderFoldMarker(isFolded: boolean, showsFoldInConnector: boolean): string {
    return isFolded && !showsFoldInConnector ? theme.fg('accent', '⊞ ') : '';
  }

  /** Active path marker: shown right before entry text when on the active path. */
  private renderPathMarker(entryId: string): string {
    return this.activePathIds.has(entryId) ? theme.fg('accent', '• ') : '';
  }

  /** Label chip: shown when entry has a label. */
  private renderLabel(flatNode: FlatNode): string {
    return flatNode.node.label ? theme.fg('warning', `[${flatNode.node.label}] `) : '';
  }

  /** Label timestamp chip: shown when labels and timestamps are enabled. */
  private renderLabelTimestamp(flatNode: FlatNode): string {
    if (!this.showLabelTimestamps || !flatNode.node.label || !flatNode.node.labelTimestamp) {
      return '';
    }
    return theme.fg('muted', `${this.formatLabelTimestamp(flatNode.node.labelTimestamp)} `);
  }

  /**
   * The tree prefix: indentation at 3 columns per level, each level showing
   * its inherited gutter, the node's own connector, and the fold indicator.
   */
  private buildTreePrefix(flatNode: FlatNode): string {
    const entry = flatNode.node.entry;
    const displayIndent = this.computeDisplayIndent(flatNode);
    const connector = this.computeConnector(flatNode);
    const connectorPosition = connector ? displayIndent - 1 : -1;
    const isFolded = this.foldedNodes.has(entry.id);
    const prefixChars: string[] = [];
    for (let j = 0; j < displayIndent * 3; j++) {
      prefixChars.push(this.renderGutterChar(j, connectorPosition, connector, flatNode, isFolded));
    }
    return prefixChars.join('');
  }

  /** Display indent accounting for multiple-roots mode (roots at 0, not 1). */
  private computeDisplayIndent(flatNode: FlatNode): number {
    return this.multipleRoots ? Math.max(0, flatNode.indent - 1) : flatNode.indent;
  }

  /** Connector glyph for a node, or empty when it is not shown. */
  private computeConnector(flatNode: FlatNode): string {
    if (!flatNode.showConnector || flatNode.isVirtualRootChild) return '';
    return flatNode.isLast ? '└─ ' : '├─ ';
  }

  /** Render one character of the gutter at position j. */
  private renderGutterChar(
    j: number,
    connectorPosition: number,
    connector: string,
    flatNode: FlatNode,
    isFolded: boolean
  ): string {
    const level = Math.floor(j / 3);
    const posInLevel = j % 3;
    const gutter = flatNode.gutters.find((g) => g.position === level);
    if (gutter) return this.renderGutterCharGutter(posInLevel, gutter);
    if (connector && level === connectorPosition)
      return this.renderGutterCharConnector(posInLevel, flatNode, isFolded);
    return ' ';
  }

  /** Render a gutter character for a gutter entry. */
  private renderGutterCharGutter(posInLevel: number, gutter: { show: boolean }): string {
    return posInLevel === 0 ? (gutter.show ? '│' : ' ') : ' ';
  }

  /** Render a gutter character for a connector entry. */
  private renderGutterCharConnector(
    posInLevel: number,
    flatNode: FlatNode,
    isFolded: boolean
  ): string {
    if (posInLevel === 0) return flatNode.isLast ? '└' : '├';
    if (posInLevel === 1)
      return isFolded ? '⊞' : this.isFoldable(flatNode.node.entry.id) ? '⊟' : '─';
    return ' ';
  }

  getEntryDisplayText(node: { entry: TreeEntry; label?: string }, isSelected: boolean): string {
    const entry = node.entry;
    const normalize = (s: string) => s.replace(/[\n\t]/g, ' ').trim();
    let result = '';
    switch (entry.type) {
      case 'message':
        result = this.renderMessageEntry(entry.message!, normalize);
        break;
      case 'custom_message':
        result = this.renderCustomMessageEntry(entry, normalize);
        break;
      case 'compaction':
      case 'branch_summary':
      case 'model_change':
      case 'thinking_level_change':
      case 'custom':
      case 'context_edit':
      case 'label':
        result = this.simpleEntryText(entry, normalize);
        break;
      case 'session_info':
        result = this.renderSessionInfoEntry(entry);
        break;
      default:
        result = '';
    }
    return isSelected ? theme.bold(result) : result;
  }

  /** Render a message entry (user/assistant/toolResult/bashExecution). */
  private renderMessageEntry(
    msg: NonNullable<TreeEntry['message']>,
    normalize: (s: string) => string
  ): string {
    return this.messageDisplayText(msg, normalize);
  }

  /** Render a custom_message entry. */
  private renderCustomMessageEntry(entry: TreeEntry, normalize: (s: string) => string): string {
    return (
      theme.fg('customMessageLabel', `[${entry.customType}]: `) +
      normalize(this.customMessageContent(entry))
    );
  }

  /** Render a session_info entry (title or empty placeholder). */
  private renderSessionInfoEntry(entry: TreeEntry): string {
    return entry.name
      ? theme.fg('dim', `[title: ${entry.name}]`)
      : [
          theme.fg('dim', '[title: '),
          theme.italic(theme.fg('dim', 'empty')),
          theme.fg('dim', ']'),
        ].join('');
  }

  /** One message entry, by role: user text, assistant answer, tool result, bash. */
  private messageDisplayText(
    msg: NonNullable<TreeEntry['message']>,
    normalize: (s: string) => string
  ): string {
    switch (msg.role) {
      case 'user':
        return this.renderUserMessage(msg, normalize);
      case 'assistant':
        return this.renderAssistantMessage(msg, normalize);
      case 'toolResult':
        return this.renderToolResultMessage(msg, normalize);
      case 'bashExecution':
        return this.renderBashMessage(msg, normalize);
      default:
        return theme.fg('dim', `[${String(msg.role)}]`);
    }
  }

  /** Render a user message entry. */
  private renderUserMessage(
    msg: NonNullable<TreeEntry['message']>,
    normalize: (s: string) => string
  ): string {
    return theme.fg('accent', 'user: ') + normalize(this.extractContent(msg.content));
  }

  /** Render an assistant message entry. */
  private renderAssistantMessage(
    msg: NonNullable<TreeEntry['message']>,
    normalize: (s: string) => string
  ): string {
    const textContent = normalize(this.extractContent(msg.content));
    const head = theme.fg('success', 'assistant: ');
    if (textContent) return head + textContent;
    if (msg.stopReason === 'aborted') return head + theme.fg('muted', '(aborted)');
    if (msg.errorMessage)
      return head + theme.fg('error', normalize(msg.errorMessage).slice(0, MAX_ERROR_LENGTH));
    return head + theme.fg('muted', '(no content)');
  }

  /** Render a tool result message entry. */
  private renderToolResultMessage(
    msg: NonNullable<TreeEntry['message']>,
    _normalize: (s: string) => string
  ): string {
    const toolCall = msg.toolCallId ? this.toolCallMap.get(msg.toolCallId) : undefined;
    return toolCall
      ? this.renderToolCallResult(toolCall)
      : this.renderUnknownToolResult(msg.toolName);
  }

  /** Render a tool call result with its name and arguments. */
  private renderToolCallResult(toolCall: { name: string; arguments: ToolCallArgs }): string {
    return theme.fg('muted', this.formatToolCall(toolCall.name, toolCall.arguments));
  }

  /** Render an unknown tool result (no call mapping found). */
  private renderUnknownToolResult(toolName: string | undefined): string {
    return theme.fg('muted', `[${toolName ?? 'tool'}]`);
  }

  /** Render a bash execution message entry. */
  private renderBashMessage(
    msg: NonNullable<TreeEntry['message']>,
    normalize: (s: string) => string
  ): string {
    return theme.fg('dim', `[bash]: ${normalize(msg.command ?? '')}`);
  }

  /** The text of a custom message, whether stored as a string or blocks. */
  /** The single-line entry kinds: one format each, no branching on content. */
  private simpleEntryText(entry: TreeEntry, normalize: (s: string) => string): string {
    switch (entry.type) {
      case 'compaction':
        return this.formatCompactionText(entry);
      case 'branch_summary':
        return theme.fg('warning', `[branch summary]: `) + normalize(entry.summary!);
      case 'model_change':
        return theme.fg('dim', `[model: ${entry.modelId}]`);
      case 'thinking_level_change':
        return theme.fg('dim', `[thinking: ${entry.thinkingLevel}]`);
      case 'custom':
        return theme.fg('dim', `[custom: ${entry.customType}]`);
      case 'context_edit':
        return theme.fg(
          'dim',
          `[context ${entry.replacement === null ? 'omit' : 'replace'}: ${entry.targetId}]`
        );
      case 'label':
        return theme.fg('dim', `[label: ${entry.label ?? '(cleared)'}]`);
      default:
        return '';
    }
  }

  /** Format a compaction entry into a single-line summary. */
  private formatCompactionText(entry: TreeEntry): string {
    const tokens = Math.round((entry.tokensBefore ?? 0) / TOKENS_DIVISOR);
    return theme.fg('borderAccent', `[compaction: ${tokens}k tokens]`);
  }

  private customMessageContent(entry: TreeEntry): string {
    if (!entry.content) return '';
    if (typeof entry.content === 'string') return entry.content;
    return entry.content
      .filter((c) => c.type === 'text')
      .map((c) => c.text)
      .join('');
  }

  formatLabelTimestamp(timestamp: string): string {
    const date = new Date(timestamp);
    const now = new Date();
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    const time = `${hours}:${minutes}`;
    if (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate()
    ) {
      return time;
    }
    const month = date.getMonth() + 1;
    const day = date.getDate();
    if (date.getFullYear() === now.getFullYear()) {
      return `${month}/${day} ${time}`;
    }
    const year = date.getFullYear().toString().slice(-2);
    return `${year}/${month}/${day} ${time}`;
  }

  extractContent(content: unknown): string {
    return TreeList.extractFullContent(content).slice(0, MAX_CONTENT_PREVIEW);
  }

  static extractFullContent(content: unknown): string {
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';
    let result = '';
    for (const block of content) {
      if (typeof block === 'object' && block !== null && 'type' in block && block.type === 'text') {
        result += (block as { text: string }).text;
      }
    }
    return result;
  }

  getEntryCopyText(node: { entry: TreeEntry }): string | undefined {
    const entry = node.entry;
    const getter = TreeList.ENTRY_COPY_GETTERS[entry.type];
    if (!getter) return undefined;
    const text = getter(entry);
    return text?.trim() ? text : undefined;
  }

  /** Copy text getters, keyed by entry type. */
  private static readonly ENTRY_COPY_GETTERS: Record<
    TreeEntry['type'],
    (entry: TreeEntry) => string | undefined
  > = {
    custom_message: (entry) =>
      entry.content ? TreeList.extractFullContent(entry.content) : undefined,
    compaction: (entry) => entry.summary,
    branch_summary: (entry) => entry.summary,
    context_edit: (entry) => entry.summary,
    custom: (entry) => entry.summary,
    label: (entry) => entry.label ?? undefined,
    message: (entry) => {
      if (entry.message && entry.message.role === 'bashExecution') return entry.message.command;
      if (entry.message && 'content' in entry.message) {
        const text = entry.message.content
          ? TreeList.extractFullContent(entry.message.content)
          : '';
        if (!text && entry.message.role === 'assistant') return entry.message.errorMessage;
        return text;
      }
      return undefined;
    },
    model_change: (entry) => entry.modelId ?? undefined,
    session_info: (entry) => entry.name ?? undefined,
    thinking_level_change: (entry) => entry.thinkingLevel ?? undefined,
    usage: () => undefined,
  };

  hasTextContent(content: unknown): boolean {
    if (typeof content === 'string') return content.trim().length > 0;
    if (!Array.isArray(content)) return false;
    return content.some(
      (c) =>
        typeof c === 'object' &&
        c !== null &&
        'type' in c &&
        c.type === 'text' &&
        typeof (c as { text: string }).text === 'string' &&
        (c as { text: string }).text.trim().length > 0
    );
  }

  formatToolCall(name: string, args: ToolCallArgs): string {
    return TreeList.TOOL_CALL_FORMATTERS[name]?.(args) ?? this.formatDefaultToolCall(name, args);
  }

  /** Format the default tool call when no specific formatter exists. */
  private formatDefaultToolCall(name: string, args: ToolCallArgs): string {
    const argsStr = JSON.stringify(args).slice(0, MAX_TOOL_ARGS_PREVIEW);
    return `[${name}: ${argsStr}${JSON.stringify(args).length > MAX_TOOL_ARGS_PREVIEW ? '...' : ''}]`;
  }

  /** Tool call formatters, keyed by tool name. Static so they need no instance state. */
  private static readonly TOOL_CALL_FORMATTERS: Record<string, (args: ToolCallArgs) => string> = {
    read: (args) => `[read: ${String(args.path ?? args.file_path ?? '')}]`,
    write: (args) => `[write: ${String(args.path ?? args.file_path ?? '')}]`,
    edit: (args) => `[edit: ${String(args.path ?? args.file_path ?? '')}]`,
    bash: (args) => {
      const rawCmd = String(args.command ?? '');
      const cmd = rawCmd
        .replace(/[\n\t]/g, ' ')
        .trim()
        .slice(0, MAX_BASH_CMD_PREVIEW);
      return `[bash: ${cmd}${rawCmd.length > MAX_BASH_CMD_PREVIEW ? '...' : ''}]`;
    },
    grep: (args) => {
      const pattern = String(args.pattern ?? '');
      const path = String(args.path ?? '.');
      return `[grep: /${pattern}/ in ${path}]`;
    },
    find: (args) => {
      const pattern = String(args.pattern ?? '');
      const path = String(args.path ?? '.');
      return `[find: ${pattern} in ${path}]`;
    },
    ls: (args) => `[ls: ${String(args.path ?? '.')}]`,
  };

  handleInput(keyData: string): void {
    // App actions (app.tree.*) live in the app keybindings manager, not
    // pi-tui's TUI-only one.
    const kb = getAppKeybindings();
    if (this.handleNavigationKey(kb, keyData)) return;
    if (this.handleFilterModeKey(kb, keyData)) return;
    if (this.handleActionKey(kb, keyData)) return;
    this.appendSearchText(keyData);
  }

  /** Cursor movement, folding, paging, and confirmation. */
  private handleNavigationKey(kb: ReturnType<typeof getAppKeybindings>, keyData: string): boolean {
    if (this.handleCursorMovement(kb, keyData)) return true;
    if (this.handleFoldKeys(kb, keyData)) return true;
    if (this.handlePageKeys(kb, keyData)) return true;
    if (this.handleConfirmKey(kb, keyData)) return true;
    return false;
  }

  /** Handle up/down cursor movement. */
  private handleCursorMovement(kb: ReturnType<typeof getAppKeybindings>, keyData: string): boolean {
    if (kb.matches(keyData, 'tui.select.up')) {
      this.selectedIndex =
        this.selectedIndex === 0 ? this.filteredNodes.length - 1 : this.selectedIndex - 1;
      return true;
    }
    if (kb.matches(keyData, 'tui.select.down')) {
      this.selectedIndex =
        this.selectedIndex === this.filteredNodes.length - 1 ? 0 : this.selectedIndex + 1;
      return true;
    }
    return false;
  }

  /** Handle fold/unfold keys. */
  private handleFoldKeys(kb: ReturnType<typeof getAppKeybindings>, keyData: string): boolean {
    if (kb.matches(keyData, 'app.tree.foldOrUp')) return (this.toggleFoldOrWalk('up'), true);
    if (kb.matches(keyData, 'app.tree.unfoldOrDown')) return (this.toggleFoldOrWalk('down'), true);
    return false;
  }

  /** Handle page up/down keys. */
  private handlePageKeys(kb: ReturnType<typeof getAppKeybindings>, keyData: string): boolean {
    if (kb.matches(keyData, 'tui.editor.cursorLeft') || kb.matches(keyData, 'tui.select.pageUp')) {
      this.selectedIndex = Math.max(0, this.selectedIndex - this.maxVisibleLines);
      return true;
    }
    if (
      kb.matches(keyData, 'tui.editor.cursorRight') ||
      kb.matches(keyData, 'tui.select.pageDown')
    ) {
      this.selectedIndex = Math.min(
        this.filteredNodes.length - 1,
        this.selectedIndex + this.maxVisibleLines
      );
      return true;
    }
    return false;
  }

  /** Handle confirm key. */
  private handleConfirmKey(kb: ReturnType<typeof getAppKeybindings>, keyData: string): boolean {
    if (kb.matches(keyData, 'tui.select.confirm')) {
      const selected = this.filteredNodes[this.selectedIndex];
      if (selected && this.onSelect) this.onSelect(selected.node.entry.id);
      return true;
    }
    return false;
  }

  /** Fold/unfold the selected subtree, or move along the branch when it cannot be. */
  private toggleFoldOrWalk(direction: 'up' | 'down'): void {
    const currentId = this.filteredNodes[this.selectedIndex]?.node.entry.id;
    if (direction === 'up') {
      if (currentId && this.isFoldable(currentId) && !this.foldedNodes.has(currentId)) {
        this.foldedNodes.add(currentId);
        this.applyFilter();
      } else {
        this.selectedIndex = this.findBranchSegmentStart('up');
      }
      return;
    }
    if (currentId && this.foldedNodes.has(currentId)) {
      this.foldedNodes.delete(currentId);
      this.applyFilter();
    } else {
      this.selectedIndex = this.findBranchSegmentStart('down');
    }
  }

  /** Filter modes: the five direct toggles and the two cycles. */
  private handleFilterModeKey(kb: ReturnType<typeof getAppKeybindings>, keyData: string): boolean {
    if (this.handleDirectModeToggle(kb, keyData)) return true;
    if (this.handleCycleFilter(kb, keyData)) return true;
    if (this.handleDeleteCharBackward(kb, keyData)) return true;
    return false;
  }

  /** Toggle between default and the filter's own mode for direct filter keys. */
  private handleDirectModeToggle(
    kb: ReturnType<typeof getAppKeybindings>,
    keyData: string
  ): boolean {
    const mappings: Array<[string, FilterMode]> = [
      ['app.tree.filter.default', 'default'],
      ['app.tree.filter.noTools', 'no-tools'],
      ['app.tree.filter.userOnly', 'user-only'],
      ['app.tree.filter.labeledOnly', 'labeled-only'],
      ['app.tree.filter.all', 'all'],
    ];
    for (const [key, mode] of mappings) {
      if (kb.matches(keyData, key as keyof Keybindings)) {
        const target = this.filterMode === mode ? 'default' : mode;
        this.setFilterMode(target);
        return true;
      }
    }
    return false;
  }

  /** Cycle forward or backward through all filter modes. */
  private handleCycleFilter(kb: ReturnType<typeof getAppKeybindings>, keyData: string): boolean {
    if (
      !kb.matches(keyData, 'app.tree.filter.cycleBackward') &&
      !kb.matches(keyData, 'app.tree.filter.cycleForward')
    ) {
      return false;
    }
    const step = kb.matches(keyData, 'app.tree.filter.cycleForward') ? 1 : -1;
    const index = FILTER_MODES.indexOf(this.filterMode);
    this.setFilterMode(FILTER_MODES[(index + step + FILTER_MODES.length) % FILTER_MODES.length]!);
    return true;
  }

  /** Handle backspace in search: clear query and refilter. */
  private handleDeleteCharBackward(
    kb: ReturnType<typeof getAppKeybindings>,
    keyData: string
  ): boolean {
    if (!kb.matches(keyData, 'tui.editor.deleteCharBackward')) return false;
    if (this.searchQuery.length > 0) {
      this.searchQuery = this.searchQuery.slice(0, -1);
      this.foldedNodes.clear();
      this.applyFilter();
    }
    return true;
  }

  /** Set filter mode, clear folds, and refilter. */
  private setFilterMode(mode: FilterMode): void {
    this.filterMode = mode;
    this.foldedNodes.clear();
    this.applyFilter();
  }

  /** Copy, cancel, label editing, and timestamp visibility. */
  private handleActionKey(kb: ReturnType<typeof getAppKeybindings>, keyData: string): boolean {
    if (kb.matches(keyData, 'app.message.copy')) {
      this.copySelected();
      return true;
    }
    if (kb.matches(keyData, 'tui.select.cancel')) {
      // A non-empty search is cleared first; only an idle search cancels out.
      if (this.searchQuery) {
        this.searchQuery = '';
        this.foldedNodes.clear();
        this.applyFilter();
      } else {
        this.onCancel?.();
      }
      return true;
    }
    if (kb.matches(keyData, 'app.tree.editLabel')) {
      const selected = this.filteredNodes[this.selectedIndex];
      if (selected && this.onLabelEdit)
        this.onLabelEdit(selected.node.entry.id, selected.node.label);
      return true;
    }
    if (kb.matches(keyData, 'app.tree.toggleLabelTimestamp')) {
      this.showLabelTimestamps = !this.showLabelTimestamps;
      return true;
    }
    return false;
  }

  /** Printable keystrokes extend the search query; control keys are ignored. */
  private appendSearchText(keyData: string): void {
    let hasControlChars = false;
    for (let i = 0; i < keyData.length; i++) {
      const code = keyData.charCodeAt(i);
      if (
        code < CONTROL_CHAR_THRESHOLD ||
        code === DEL_CHAR_CODE ||
        (code >= C1_CONTROL_START && code <= C1_CONTROL_END)
      ) {
        hasControlChars = true;
        break;
      }
    }
    if (!hasControlChars && keyData.length > 0) {
      this.searchQuery += keyData;
      this.foldedNodes.clear();
      this.applyFilter();
    }
  }

  /**
   * Whether a node can be folded. A node is foldable if it has visible children
   * and is either a root (no visible parent) or a segment start (visible parent
   * has multiple visible children).
   */
  isFoldable(entryId: string): boolean {
    const children = this.visibleChildrenMap.get(entryId);
    if (!children || children.length === 0) return false;
    const parentId = this.visibleParentMap.get(entryId);
    if (parentId === null || parentId === undefined) return true;
    const siblings = this.visibleChildrenMap.get(parentId);
    return siblings !== undefined && siblings.length > 1;
  }

  /**
   * Find the index of the next branch segment start in the given direction.
   * A segment start is the first child of a branch point.
   *
   * "up" walks the visible parent chain; "down" walks visible children
   * (always following the first child).
   */
  findBranchSegmentStart(direction: 'up' | 'down'): number {
    const selectedId = this.filteredNodes[this.selectedIndex]?.node.entry.id;
    if (!selectedId) return this.selectedIndex;
    const indexByEntryId = new Map(this.filteredNodes.map((node, i) => [node.node.entry.id, i]));
    return direction === 'down'
      ? this.findBranchSegmentStartDown(selectedId, indexByEntryId)
      : this.findBranchSegmentStartUp(selectedId, indexByEntryId);
  }

  /** Walk visible children downward to find a branch segment start. */
  private findBranchSegmentStartDown(
    selectedId: string,
    indexByEntryId: Map<string, number>
  ): number {
    let currentId = selectedId;
    while (true) {
      const children = this.visibleChildrenMap.get(currentId) ?? [];
      if (children.length === 0) return indexByEntryId.get(currentId) ?? this.selectedIndex;
      if (children.length > 1) return indexByEntryId.get(children[0]!) ?? this.selectedIndex;
      currentId = children[0]!;
    }
  }

  /** Walk visible parents upward to find a branch segment start. */
  private findBranchSegmentStartUp(
    selectedId: string,
    indexByEntryId: Map<string, number>
  ): number {
    let currentId = selectedId;
    while (true) {
      const parentId = this.visibleParentMap.get(currentId) ?? null;
      if (parentId === null) return indexByEntryId.get(currentId) ?? this.selectedIndex;
      const children = this.visibleChildrenMap.get(parentId) ?? [];
      if (children.length > 1) {
        const segmentStart = indexByEntryId.get(currentId);
        if (segmentStart !== undefined && segmentStart < this.selectedIndex) {
          return segmentStart;
        }
      }
      currentId = parentId;
    }
  }
}

/** Component that displays the current search query */
class SearchLine {
  treeList: TreeList;
  constructor(treeList: TreeList) {
    this.treeList = treeList;
  }
  invalidate(): void {}
  render(width: number): string[] {
    const query = this.treeList.getSearchQuery();
    if (query) {
      return [
        truncateToWidth(
          `  ${theme.fg('muted', 'Type to search:')} ${theme.fg('accent', query)}`,
          width
        ),
      ];
    }
    return [truncateToWidth(`  ${theme.fg('muted', 'Type to search:')}`, width)];
  }
  handleInput(_keyData: string): void {}
}

/** Component that renders tree help as semantic rows with chunk-aware wrapping */
class TreeHelp {
  invalidate(): void {}
  render(width: number): string[] {
    const items = TREE_HELP_ITEMS.map(({ keys, label, labelFirst }) => {
      const text = formatHelpKeys(keys);
      if (!text) return label;
      return labelFirst ? `${label} ${text}` : `${text} ${label}`;
    });
    const availableWidth = Math.max(1, width);
    const indent = '  ';
    const separator = ' · ';
    const lines: string[] = [];
    let currentLine = '';
    for (const item of items) {
      const candidate = currentLine
        ? `${currentLine}${separator}${item}`
        : visibleWidth(`${indent}${item}`) <= availableWidth
          ? `${indent}${item}`
          : item;
      if (!currentLine || visibleWidth(candidate) <= availableWidth) {
        currentLine = candidate;
        continue;
      }
      lines.push(...wrapTextWithAnsi(currentLine.trimEnd(), availableWidth));
      currentLine = visibleWidth(`${indent}${item}`) <= availableWidth ? `${indent}${item}` : item;
    }
    if (currentLine) {
      lines.push(...wrapTextWithAnsi(currentLine.trimEnd(), availableWidth));
    }
    return lines.map((line) => theme.fg('muted', line));
  }
}

const TREE_HELP_ITEMS = [
  { keys: ['tui.select.up', 'tui.select.down'], label: 'move' },
  { keys: ['tui.editor.cursorLeft', 'tui.editor.cursorRight'], label: 'page' },
  { keys: ['app.tree.foldOrUp', 'app.tree.unfoldOrDown'], label: 'branch' },
  { keys: ['app.message.copy'], label: 'copy' },
  { keys: ['app.tree.editLabel'], label: 'label' },
  { keys: ['app.tree.toggleLabelTimestamp'], label: 'label time' },
  {
    keys: [
      'app.tree.filter.default',
      'app.tree.filter.noTools',
      'app.tree.filter.userOnly',
      'app.tree.filter.labeledOnly',
      'app.tree.filter.all',
    ],
    label: 'filters',
    labelFirst: true,
  },
  {
    keys: ['app.tree.filter.cycleForward', 'app.tree.filter.cycleBackward'],
    label: 'cycle',
    labelFirst: true,
  },
];

function formatHelpKeys(keybindings: string[]): string {
  const keys: string[] = [];
  const kb = getAppKeybindings();
  for (const keybinding of keybindings) {
    const key = kb.getKeys(keybinding as keyof Keybindings)[0];
    if (key !== undefined) keys.push(key);
  }
  if (keys.length === 0) return '';
  return formatKeyText(compactRawKeys(keys))
    .replace(/\bpageUp\b/g, 'pgup')
    .replace(/\bpageDown\b/g, 'pgdn')
    .replace(/\bup\b/g, '↑')
    .replace(/\bdown\b/g, '↓')
    .replace(/\bleft\b/g, '←')
    .replace(/\bright\b/g, '→');
}

function compactRawKeys(keys: string[]): string {
  if (keys.length === 1) return keys[0]!;
  const parts = keys.map((key) => {
    const separatorIndex = key.lastIndexOf('+');
    return separatorIndex === -1
      ? { prefix: '', suffix: key }
      : { prefix: key.slice(0, separatorIndex + 1), suffix: key.slice(separatorIndex + 1) };
  });
  const prefix = parts[0]!.prefix;
  return prefix && parts.every((part) => part.prefix === prefix)
    ? `${prefix}${parts.map((part) => part.suffix).join('/')}`
    : keys.join('/');
}

/** Label input component shown when editing a label */
class LabelInput {
  input: Input;
  entryId: string;
  onSubmit?: (entryId: string, label: string | undefined) => void;
  onCancel?: () => void;
  _focused = false;

  get focused(): boolean {
    return this._focused;
  }
  set focused(value: boolean) {
    this._focused = value;
    this.input.focused = value;
  }

  constructor(entryId: string, currentLabel: string | undefined) {
    this.entryId = entryId;
    this.input = new Input();
    if (currentLabel) {
      this.input.setValue(currentLabel);
    }
  }

  invalidate(): void {}

  render(width: number): string[] {
    const lines: string[] = [];
    const indent = '  ';
    const availableWidth = width - indent.length;
    lines.push(truncateToWidth(`${indent}${theme.fg('muted', 'Label (empty to remove):')}`, width));
    lines.push(
      ...this.input.render(availableWidth).map((line) => truncateToWidth(`${indent}${line}`, width))
    );
    lines.push(
      truncateToWidth(
        `${indent}${keyHint('tui.select.confirm', 'save')}  ${keyHint('tui.select.cancel', 'cancel')}`,
        width
      )
    );
    return lines;
  }

  handleInput(keyData: string): void {
    const kb = getAppKeybindings();
    if (kb.matches(keyData, 'tui.select.confirm')) {
      const value = this.input.getValue().trim();
      this.onSubmit?.(this.entryId, value || undefined);
    } else if (kb.matches(keyData, 'tui.select.cancel')) {
      this.onCancel?.();
    } else {
      this.input.handleInput(keyData);
    }
  }
}

interface TreeSelectorCallbacks {
  onSelect: (entryId: string) => void;
  onCancel: () => void;
  onLabelChange?: (entryId: string, label: string | undefined) => void;
  onCopy?: (text: string | undefined) => void;
}

/** Component that renders a session tree selector for navigation */
export class TreeSelectorComponent extends Container {
  treeList: TreeList;
  labelInput: LabelInput | null = null;
  labelInputContainer: Container;
  treeContainer: Container;
  onLabelChangeCallback?: (entryId: string, label: string | undefined) => void;
  onCopy?: (text: string | undefined) => void;
  _focused = false;

  get focused(): boolean {
    return this._focused;
  }
  set focused(value: boolean) {
    this._focused = value;
    // Propagate to labelInput when it's active
    if (this.labelInput) {
      this.labelInput.focused = value;
    }
  }

  constructor(
    tree: SessionTreeNode[],
    currentLeafId: string | null,
    terminalHeight: number,
    callbacks: TreeSelectorCallbacks,
    initialSelectedId?: string,
    initialFilterMode?: FilterMode
  ) {
    super();
    this.onLabelChangeCallback = callbacks.onLabelChange;
    const maxVisibleLines = Math.max(
      MIN_VISIBLE_LINES,
      Math.floor(terminalHeight / TERMINAL_HEIGHT_DIVISOR)
    );
    this.treeList = new TreeList(
      tree,
      currentLeafId,
      maxVisibleLines,
      initialSelectedId,
      initialFilterMode
    );
    this.treeList.onSelect = callbacks.onSelect;
    this.treeList.onCancel = callbacks.onCancel;
    this.treeList.onCopy = (text) => this.onCopy?.(text);
    this.treeList.onLabelEdit = (entryId, currentLabel) =>
      this.showLabelInput(entryId, currentLabel);
    this.treeContainer = new Container();
    this.treeContainer.addChild(this.treeList);
    this.labelInputContainer = new Container();
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorderComponent());
    this.addChild(new Text(theme.bold('  Session Tree'), 1, 0));
    this.addChild(new TreeHelp());
    this.addChild(new SearchLine(this.treeList));
    this.addChild(new DynamicBorderComponent());
    this.addChild(new Spacer(1));
    this.addChild(this.treeContainer);
    this.addChild(this.labelInputContainer);
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorderComponent());
    if (tree.length === 0) {
      setTimeout(() => callbacks.onCancel(), EMPTY_TREE_TIMEOUT_MS);
    }
  }

  showLabelInput(entryId: string, currentLabel: string | undefined): void {
    this.labelInput = new LabelInput(entryId, currentLabel);
    this.labelInput.onSubmit = (id, label) => {
      this.treeList.updateNodeLabel(id, label);
      this.onLabelChangeCallback?.(id, label);
      this.hideLabelInput();
    };
    this.labelInput.onCancel = () => this.hideLabelInput();
    // Propagate current focused state to the new labelInput
    this.labelInput.focused = this._focused;
    this.treeContainer.clear();
    this.labelInputContainer.clear();
    this.labelInputContainer.addChild(this.labelInput);
  }

  hideLabelInput(): void {
    this.labelInput = null;
    this.labelInputContainer.clear();
    this.treeContainer.clear();
    this.treeContainer.addChild(this.treeList);
  }

  get capturesViewportInput(): boolean {
    return this.labelInput === null;
  }

  handleInput(keyData: string): void {
    if (this.labelInput) {
      this.labelInput.handleInput(keyData);
    } else {
      this.treeList.handleInput(keyData);
    }
  }

  getTreeList(): TreeList {
    return this.treeList;
  }
}
