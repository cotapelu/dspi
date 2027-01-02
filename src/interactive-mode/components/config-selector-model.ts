/**
 * The config browser's pure model — row builders, grouping, flat-list
 * navigation — split out of ./config-selector.ts. No TUI, no I/O.
 */

import { BUILTIN_COLORS } from '../theme/theme.ts';

// ── Pure model ───────────────────────────────────────────────────────────────

/** Which live source produced a row. */
export type ConfigResourceKind = 'settings' | 'skills' | 'themes';

/** Package rows ship inside a plugin; top-level rows are directories on disk. */
export type ConfigOrigin = 'package' | 'top-level';

/** User rows live in the profile's home scope; project rows in the workspace. */
export type ConfigScope = 'user' | 'project';

/** Subgroup headings, in the order they are shown inside a group. */
export const RESOURCE_KIND_LABELS: Readonly<Record<ConfigResourceKind, string>> = {
  settings: 'Config namespaces',
  skills: 'Skills',
  themes: 'Themes',
};

const KIND_ORDER: readonly ConfigResourceKind[] = ['settings', 'skills', 'themes'];

/** Settings namespace source tag: every namespace is a profile plugin row. */
const SETTINGS_SOURCE = 'dsh-profile';

/** Package sources that render as the fixed "Built-in" group header. */
const BUILTIN_SOURCES: ReadonlySet<string> = new Set(['builtin', 'bundled', 'runtime']);

/** Every built-in source collapses into this one bucket, whatever it ships as. */
const BUILTIN_BUCKET = 'builtin';

/** Package sources whose header is a phrase instead of `${source} (${scope})`. */
const PACKAGE_SOURCE_LABELS: Readonly<Record<string, string>> = {
  [SETTINGS_SOURCE]: 'Profile plugin rows',
};

/** One browsable resource row. */
export interface ConfigRow {
  kind: ConfigResourceKind;
  /** Settings namespace, skill name, or theme name. */
  id: string;
  origin: ConfigOrigin;
  scope: ConfigScope;
  /** Provenance inside the bucket: skill discovery source, theme origin, tag. */
  source: string;
  /** Absolute path when the live record carries one (filesystem skills). */
  path?: string;
  /** One-line description shown beside the row. */
  description?: string;
}

/** Settings namespace descriptor, structurally matched to `describe()` output. */
export interface ConfigNamespaceDescriptor {
  ns: string;
  revision: number;
}

/** Skill summary, structurally matched to `skills.list()` output. */
export interface ConfigSkillRecord {
  name: string;
  description?: string;
  source?: string;
  path?: string;
}

// ── path helpers ──────────────────────────────────────────────────────────────

/** Last segment of a POSIX or Windows path. */
export function pathBasename(path: string): string {
  const parts = path.split(/[/\\]/).filter(Boolean);
  return parts.length === 0 ? path : parts[parts.length - 1]!;
}

/** Parent directory of a path; `.` when the path has no directory part. */
export function pathDirname(path: string): string {
  const index = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  if (index < 0) return '.';
  if (index === 0) return '/';
  return path.slice(0, index);
}

/**
 * Scope of a skill from its discovery `source` (`SkillSummary.source`).
 * `project-*` sources are workspace-scoped; every other source — the user's
 * `~/.dsh/skills`, `~/.agents/skills`, custom dirs, and package contributions —
 * is read from the profile-wide layer.
 */
export function skillScopeOf(source: string | undefined): ConfigScope {
  return source === 'project-dsh' || source === 'project-agents' ? 'project' : 'user';
}

/** Package skills ship inside a plugin; every other source is a directory. */
export function skillOriginOf(source: string | undefined): ConfigOrigin {
  return source === 'bundled' || source === 'runtime' ? 'package' : 'top-level';
}

/**
 * Discovery root of a skill path: skills live at `<root>/<name>/SKILL.md`, so
 * the root is two directories up. Virtual skills (no path) have no root.
 */
export function skillRootDir(path: string | undefined): string | undefined {
  if (path === undefined) return undefined;
  const dir = pathDirname(path);
  if (pathBasename(path) !== 'SKILL.md') return dir;
  const root = pathDirname(dir);
  return root === dir ? undefined : root;
}

/** A `~/.dsh/skills`-style tail: last two segments, always ending in `/`. */
export function formatBaseDir(dir: string, home?: string): string {
  const shortened =
    home !== undefined && home !== '' && dir.startsWith(home) ? `~${dir.slice(home.length)}` : dir;
  const parts = shortened.split('/').filter(Boolean);
  const tail = parts.slice(-2).join('/');
  return `${tail === '' ? shortened : tail}/`;
}

// ── row builders ─────────────────────────────────────────────────────────────

/** Project a live skill record onto a browser row. */
export function skillConfigRow(skill: ConfigSkillRecord): ConfigRow {
  const source = skill.source ?? 'unknown';
  return {
    kind: 'skills',
    id: skill.name,
    origin: skillOriginOf(source),
    scope: skillScopeOf(source),
    source,
    ...(skill.path === undefined ? {} : { path: skill.path }),
    ...(skill.description === undefined || skill.description.trim() === ''
      ? {}
      : { description: skill.description }),
  };
}

/** Project one settings namespace descriptor onto a browser row. */
export function namespaceConfigRow(descriptor: ConfigNamespaceDescriptor): ConfigRow {
  return {
    kind: 'settings',
    id: descriptor.ns,
    origin: 'package',
    scope: 'user',
    source: SETTINGS_SOURCE,
    description: `config form · revision ${descriptor.revision}`,
  };
}

/** Built-in themes: dspi ships the palettes, so they read as package rows. */
export function builtinThemeRows(names: readonly string[]): ConfigRow[] {
  return names.map((name) => {
    const profile = BUILTIN_COLORS[name];
    return {
      kind: 'themes' as const,
      id: name,
      origin: 'package' as const,
      scope: 'user' as const,
      source: 'builtin',
      ...(profile === undefined ? {} : { description: profile.description }),
    };
  });
}

// ── grouping ─────────────────────────────────────────────────────────────────

/** Group header inputs: the origin/scope/source triple plus a base directory. */
export interface ConfigGroupMeta {
  origin: ConfigOrigin;
  scope: ConfigScope;
  source: string;
  /** Discovery directory, for sources that are a directory on disk. */
  baseDir?: string;
}

/**
 * The group header phrase: built-ins collapse to one phrase, package sources
 * name themselves, and directory sources show the directory they came from.
 */
export function describeGroupLabel(meta: ConfigGroupMeta, home?: string): string {
  if (BUILTIN_SOURCES.has(meta.source)) {
    return meta.scope === 'user' ? 'Built-in' : 'Built-in (project override)';
  }
  if (meta.origin === 'package') {
    return PACKAGE_SOURCE_LABELS[meta.source] ?? `${meta.source} (${meta.scope})`;
  }
  if (meta.baseDir !== undefined) {
    const dir = formatBaseDir(meta.baseDir, home);
    return meta.scope === 'user' ? `User (${dir})` : `Project (${dir})`;
  }
  return meta.scope === 'user' ? 'User settings' : 'Project settings';
}

/**
 * The row's display name: themes show their friendly label from BUILTIN_COLORS,
 * namespaces and themes show their id, a skill file shows its containing folder
 * (`<root>/<name>/SKILL.md` → `<name>`), and a virtual skill falls back to its name.
 */
export function normalizeDisplayName(row: ConfigRow): string {
  if (row.kind === 'themes') {
    return BUILTIN_COLORS[row.id]?.label ?? row.id;
  }
  if (row.kind !== 'skills' || row.path === undefined) return row.id;
  const fileName = pathBasename(row.path);
  return fileName === 'SKILL.md' ? pathBasename(pathDirname(row.path)) : fileName;
}

export interface ConfigItem {
  /** Stable `${kind}:${id}` identity, used to keep the selection across refills. */
  key: string;
  row: ConfigRow;
  displayName: string;
  groupKey: string;
  subgroupKey: string;
}

export interface ConfigSubgroup {
  kind: ConfigResourceKind;
  label: string;
  items: ConfigItem[];
}

export interface ConfigGroup {
  key: string;
  label: string;
  origin: ConfigOrigin;
  scope: ConfigScope;
  source: string;
  subgroups: ConfigSubgroup[];
}

/**
 * Group rows by origin → scope → source, then order groups (package first,
 * user before project, then by header), subgroups by kind, and items by name.
 */
export function buildConfigGroups(rows: readonly ConfigRow[], home?: string): ConfigGroup[] {
  const groups = new Map<string, ConfigGroup>();
  for (const row of rows) addConfigRow(groups, row, home);
  return orderConfigGroups([...groups.values()]);
}

function addConfigRow(
  groups: Map<string, ConfigGroup>,
  row: ConfigRow,
  home: string | undefined
): void {
  const baseDir = row.kind === 'skills' ? skillRootDir(row.path) : undefined;
  // Bundled skills, runtime contributions and built-in themes all read as one
  // "Built-in" bucket, so the row keeps its own source for search and display.
  const bucket = BUILTIN_SOURCES.has(row.source) ? BUILTIN_BUCKET : row.source;
  const groupKey = `${row.origin}:${row.scope}:${bucket}:${baseDir ?? ''}`;
  let group = groups.get(groupKey);
  if (group === undefined) {
    group = {
      key: groupKey,
      label: describeGroupLabel(
        {
          origin: row.origin,
          scope: row.scope,
          source: bucket,
          ...(baseDir === undefined ? {} : { baseDir }),
        },
        home
      ),
      origin: row.origin,
      scope: row.scope,
      source: bucket,
      subgroups: [],
    };
    groups.set(groupKey, group);
  }
  let subgroup = group.subgroups.find((entry) => entry.kind === row.kind);
  if (subgroup === undefined) {
    subgroup = { kind: row.kind, label: RESOURCE_KIND_LABELS[row.kind], items: [] };
    group.subgroups.push(subgroup);
  }
  subgroup.items.push({
    key: `${row.kind}:${row.id}`,
    row,
    displayName: normalizeDisplayName(row),
    groupKey,
    subgroupKey: `${groupKey}:${row.kind}`,
  });
}

function orderConfigGroups(ordered: ConfigGroup[]): ConfigGroup[] {
  ordered.sort((a, b) => {
    if (a.origin !== b.origin) return a.origin === 'package' ? -1 : 1;
    if (a.scope !== b.scope) return a.scope === 'user' ? -1 : 1;
    return a.label.localeCompare(b.label) || a.source.localeCompare(b.source);
  });
  for (const group of ordered) {
    group.subgroups.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
    for (const subgroup of group.subgroups) {
      subgroup.items.sort((a, b) => a.displayName.localeCompare(b.displayName));
    }
  }
  return ordered;
}

// ── flat list, filter, navigation ────────────────────────────────────────────

/** One rendered row of the browser: a header, a subgroup header, or a resource. */
export type ConfigFlatEntry =
  | { type: 'group'; group: ConfigGroup }
  | { type: 'subgroup'; subgroup: ConfigSubgroup; group: ConfigGroup }
  | { type: 'item'; item: ConfigItem; group: ConfigGroup; subgroup: ConfigSubgroup };

/** Flatten groups into the render order: header, subgroup header, then items. */
export function flattenConfigGroups(groups: readonly ConfigGroup[]): ConfigFlatEntry[] {
  const entries: ConfigFlatEntry[] = [];
  for (const group of groups) {
    entries.push({ type: 'group', group });
    for (const subgroup of group.subgroups) {
      entries.push({ type: 'subgroup', subgroup, group });
      for (const item of subgroup.items) entries.push({ type: 'item', item, group, subgroup });
    }
  }
  return entries;
}

/**
 * Keep the entries whose item matches every whitespace-separated query token
 * (matched against name, id, path, kind, group header, source, description),
 * together with the headers above them.
 */
export function filterConfigEntries(
  entries: readonly ConfigFlatEntry[],
  query: string
): ConfigFlatEntry[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...entries];
  const matching = new Set<ConfigItem>();
  for (const entry of entries) {
    if (entry.type !== 'item') continue;
    const haystack = [
      entry.item.displayName,
      entry.item.row.id,
      entry.item.row.path ?? '',
      RESOURCE_KIND_LABELS[entry.item.row.kind],
      entry.group.label,
      entry.item.row.source,
      entry.item.row.description ?? '',
    ]
      .join(' ')
      .toLowerCase();
    if (tokens.every((token) => haystack.includes(token))) matching.add(entry.item);
  }
  const keepGroups = new Set<ConfigGroup>();
  const keepSubgroups = new Set<ConfigSubgroup>();
  for (const entry of entries) {
    if (entry.type !== 'item' || !matching.has(entry.item)) continue;
    keepGroups.add(entry.group);
    keepSubgroups.add(entry.subgroup);
  }
  return entries.filter((entry) =>
    entry.type === 'group'
      ? keepGroups.has(entry.group)
      : entry.type === 'subgroup'
        ? keepSubgroups.has(entry.subgroup)
        : matching.has(entry.item)
  );
}

/** Index of the next selectable row in `direction`, or `from` when none. */
export function nextItemIndex(
  entries: readonly ConfigFlatEntry[],
  from: number,
  direction: 1 | -1
): number {
  let index = from + direction;
  while (index >= 0 && index < entries.length) {
    if (entries[index]!.type === 'item') return index;
    index += direction;
  }
  return from;
}

/** Closest selectable row to `index`, or -1 when the list has no rows. */
export function nearestItemIndex(entries: readonly ConfigFlatEntry[], index: number): number {
  if (entries[index]?.type === 'item') return index;
  for (let step = 1; step < entries.length; step += 1) {
    const up = index - step;
    if (up >= 0 && entries[up]!.type === 'item') return up;
    const down = index + step;
    if (down < entries.length && entries[down]!.type === 'item') return down;
  }
  return -1;
}

/** The visible window around `selectedIndex`, clamped to the list bounds. */
export function windowRange(
  selectedIndex: number,
  total: number,
  maxVisible: number
): { start: number; end: number } {
  const visible = Math.max(1, Math.floor(maxVisible));
  if (total <= visible) return { start: 0, end: total };
  const start = Math.max(0, Math.min(selectedIndex - Math.floor(visible / 2), total - visible));
  return { start, end: Math.min(start + visible, total) };
}

/** Item identity under the cursor, so a refill can restore the selection. */
export function selectedItemKey(
  entries: readonly ConfigFlatEntry[],
  selectedIndex: number
): string | undefined {
  const entry = entries[selectedIndex];
  return entry !== undefined && entry.type === 'item' ? entry.item.key : undefined;
}

/** First selectable row, or 0 when the list has no rows. */
export function firstItemIndex(entries: readonly ConfigFlatEntry[]): number {
  const index = entries.findIndex((entry) => entry.type === 'item');
  return index < 0 ? 0 : index;
}

/** Position of an item identity, or the first row when it is gone. */
export function indexOfItemKey(
  entries: readonly ConfigFlatEntry[],
  key: string | undefined
): number {
  if (key !== undefined) {
    const index = entries.findIndex((entry) => entry.type === 'item' && entry.item.key === key);
    if (index >= 0) return index;
  }
  return firstItemIndex(entries);
}

/** Rows per source kind, for the footer summary. */
export function countRowsByKind(rows: readonly ConfigRow[]): Record<ConfigResourceKind, number> {
  const counts: Record<ConfigResourceKind, number> = { settings: 0, skills: 0, themes: 0 };
  for (const row of rows) counts[row.kind] += 1;
  return counts;
}
