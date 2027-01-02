import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { stripVTControlCharacters } from 'node:util';
import type { Keybinding } from '@earendil-works/pi-tui';
import { getAppKeybindings } from '../src/interactive-mode/keybindings.ts';
import {
  ConfigSelectorComponent,
  RESOURCE_KIND_LABELS,
  builtinThemeRows,
  buildConfigGroups,
  countRowsByKind,
  describeGroupLabel,
  filterConfigEntries,
  firstItemIndex,
  flattenConfigGroups,
  formatBaseDir,
  indexOfItemKey,
  namespaceConfigRow,
  nearestItemIndex,
  nextItemIndex,
  normalizeDisplayName,
  pathBasename,
  pathDirname,
  selectedItemKey,
  skillConfigRow,
  skillOriginOf,
  skillRootDir,
  skillScopeOf,
  windowRange,
  type ConfigRow,
} from '../src/interactive-mode/components/config-selector.ts';

const HOME = '/home/quangtynu';

const namespaceRow = (ns: string, revision = 1): ConfigRow => namespaceConfigRow({ ns, revision });

/** User skill discovered under `~/.dsh/skills`. */
const userSkill = (name: string): ConfigRow =>
  skillConfigRow({
    name,
    description: `${name} description`,
    source: 'user-dsh',
    path: `${HOME}/.dsh/skills/${name}/SKILL.md`,
  });

/** Project skill discovered under the workspace's `.dsh/skills`. */
const projectSkill = (name: string, folder = name): ConfigRow =>
  skillConfigRow({
    name,
    description: `${name} description`,
    source: 'project-dsh',
    path: `/workspace/app/.dsh/skills/${folder}/SKILL.md`,
  });

/** A skill shipped inside a package (bundled). */
const bundledSkill = (name: string): ConfigRow =>
  skillConfigRow({ name, description: `${name} description`, source: 'bundled' });

/** The raw escape sequence a terminal sends for `binding` (arrows, enter, esc). */
const KEY_DATA: Partial<Record<Keybinding, string>> = {
  'tui.select.up': '\x1b[A',
  'tui.select.down': '\x1b[B',
  'tui.select.confirm': '\r',
  'app.interrupt': '\x1b',
  'app.clear': '\x03',
};

const key = (binding: Keybinding): string => {
  const data = KEY_DATA[binding];
  assert.ok(data !== undefined, `no raw key data for ${binding}`);
  // The simulated input is only meaningful if the keybinding manager really
  // binds that sequence to that action, so a renamed or rebound action fails
  // here instead of silently never matching the component's `matches` check.
  assert.ok(
    getAppKeybindings().matches(data, binding),
    `${binding} does not bind to ${JSON.stringify(data)}`
  );
  return data;
};

const plain = (component: ConfigSelectorComponent, width = 90): string =>
  component.render(width).map(stripVTControlCharacters).join('\n');

// ── path helpers ─────────────────────────────────────────────────────────────

test('path helpers split POSIX and Windows paths the same way', () => {
  assert.equal(pathBasename('/a/b/SKILL.md'), 'SKILL.md');
  assert.equal(pathBasename('C:\\skills\\foo\\SKILL.md'), 'SKILL.md');
  assert.equal(pathBasename('skill'), 'skill');
  assert.equal(pathDirname('/a/b/SKILL.md'), '/a/b');
  assert.equal(pathDirname('/SKILL.md'), '/');
  assert.equal(pathDirname('skill'), '.');
});

test('a skill path resolves to its discovery root, two directories up', () => {
  assert.equal(skillRootDir(`${HOME}/.dsh/skills/deep-research/SKILL.md`), `${HOME}/.dsh/skills`);
  assert.equal(
    skillRootDir('/workspace/app/.dsh/skills/lint/SKILL.md'),
    '/workspace/app/.dsh/skills'
  );
  // A path that is not the conventional SKILL.md layout keeps its own directory.
  assert.equal(skillRootDir('/skills/custom.md'), '/skills');
  // Virtual skills have no path and therefore no root.
  assert.equal(skillRootDir(undefined), undefined);
});

// ── scope and origin ─────────────────────────────────────────────────────────

test('skill sources resolve to the user and project scope groups', () => {
  assert.equal(skillScopeOf('user-dsh'), 'user');
  assert.equal(skillScopeOf('user-agents'), 'user');
  assert.equal(skillScopeOf('project-dsh'), 'project');
  assert.equal(skillScopeOf('project-agents'), 'project');
  // Custom dirs and package contributions are read from the profile-wide layer.
  assert.equal(skillScopeOf('custom'), 'user');
  assert.equal(skillScopeOf('bundled'), 'user');
  assert.equal(skillScopeOf(undefined), 'user');
});

test('bundled and runtime skills are package rows; the rest are directories', () => {
  assert.equal(skillOriginOf('bundled'), 'package');
  assert.equal(skillOriginOf('runtime'), 'package');
  assert.equal(skillOriginOf('user-dsh'), 'top-level');
  assert.equal(skillOriginOf('project-agents'), 'top-level');
  assert.equal(skillOriginOf(undefined), 'top-level');
});

test('skill records project onto rows with path, scope, origin and description', () => {
  const row = skillConfigRow({
    name: 'deep-research',
    description: 'research a topic',
    source: 'project-agents',
    path: '/workspace/app/.agents/skills/deep-research/SKILL.md',
  });
  assert.deepEqual(row, {
    kind: 'skills',
    id: 'deep-research',
    origin: 'top-level',
    scope: 'project',
    source: 'project-agents',
    path: '/workspace/app/.agents/skills/deep-research/SKILL.md',
    description: 'research a topic',
  });
  // A blank description is dropped rather than rendered as an empty suffix.
  const blank = skillConfigRow({ name: 'x', description: '  ', source: 'user-dsh' });
  assert.equal(blank.description, undefined);
});

test('namespace rows are package rows carrying the form revision', () => {
  assert.deepEqual(namespaceConfigRow({ ns: 'llm-pi-ai', revision: 7 }), {
    kind: 'settings',
    id: 'llm-pi-ai',
    origin: 'package',
    scope: 'user',
    source: 'dsh-profile',
    description: 'config form · revision 7',
  });
});

test('built-in themes become package rows in the built-in bucket', () => {
  assert.deepEqual(builtinThemeRows(['default', 'light']), [
    {
      kind: 'themes',
      id: 'default',
      origin: 'package',
      scope: 'user',
      source: 'builtin',
      description: 'Nâu espresso, blue cực thấp',
    },
    {
      kind: 'themes',
      id: 'light',
      origin: 'package',
      scope: 'user',
      source: 'builtin',
      description: 'Tông xanh-than nền sáng',
    },
  ]);
});

// ── labels and display names ─────────────────────────────────────────────────

test('group labels read as built-in, package, or directory provenance', () => {
  assert.equal(
    describeGroupLabel({ origin: 'package', scope: 'user', source: 'bundled' }),
    'Built-in'
  );
  assert.equal(
    describeGroupLabel({ origin: 'package', scope: 'project', source: 'runtime' }),
    'Built-in (project override)'
  );
  assert.equal(
    describeGroupLabel({ origin: 'package', scope: 'user', source: 'dsh-profile' }),
    'Profile plugin rows'
  );
  assert.equal(
    describeGroupLabel({ origin: 'package', scope: 'user', source: 'some-plugin' }),
    'some-plugin (user)'
  );
  assert.equal(
    describeGroupLabel({
      origin: 'top-level',
      scope: 'user',
      source: 'user-dsh',
      baseDir: `${HOME}/.dsh/skills`,
    }),
    'User (.dsh/skills/)'
  );
  assert.equal(
    describeGroupLabel({
      origin: 'top-level',
      scope: 'project',
      source: 'project-dsh',
      baseDir: '/workspace/app/.dsh/skills',
    }),
    'Project (.dsh/skills/)'
  );
  // A directory source with no known base falls back to the scope phrase.
  assert.equal(
    describeGroupLabel({ origin: 'top-level', scope: 'user', source: 'custom' }),
    'User settings'
  );
  assert.equal(
    describeGroupLabel({ origin: 'top-level', scope: 'project', source: 'custom' }),
    'Project settings'
  );
});

test('formatBaseDir keeps the last two path segments and ends with a slash', () => {
  assert.equal(formatBaseDir(`${HOME}/.dsh/skills`, HOME), '.dsh/skills/');
  assert.equal(formatBaseDir('/workspace/app/.dsh/skills'), '.dsh/skills/');
  assert.equal(formatBaseDir('/opt/my-skills'), 'opt/my-skills/');
  // A home-prefixed path is shortened before the tail is taken.
  assert.equal(formatBaseDir('/home/someone-else/tools', HOME), 'someone-else/tools/');
});

test('display names use the skill folder, the namespace, or the theme name', () => {
  assert.equal(normalizeDisplayName(userSkill('deep-research')), 'deep-research');
  // The folder is the browsable name even when it differs from the skill id.
  assert.equal(
    normalizeDisplayName(projectSkill('deep-research', 'research-deep')),
    'research-deep'
  );
  // A non-SKILL.md file shows its own filename.
  assert.equal(
    normalizeDisplayName(
      skillConfigRow({ name: 'x', source: 'user-dsh', path: `${HOME}/.dsh/skills/notes.md` })
    ),
    'notes.md'
  );
  // A virtual skill has no path, so the id is the display name.
  assert.equal(normalizeDisplayName(bundledSkill('bundled-skill')), 'bundled-skill');
  assert.equal(normalizeDisplayName(namespaceRow('llm-pi-ai')), 'llm-pi-ai');
  assert.equal(
    normalizeDisplayName({
      kind: 'themes',
      id: 'light',
      origin: 'package',
      scope: 'user',
      source: 'builtin',
    }),
    'Sáng'
  );
});

// ── grouping ─────────────────────────────────────────────────────────────────

test('groups nest origin then scope then source, and order package first', () => {
  const rows = [
    userSkill('alpha'),
    userSkill('beta'),
    bundledSkill('bundled-skill'),
    ...builtinThemeRows(['default', 'light']),
    projectSkill('project-skill'),
    namespaceRow('llm-pi-ai', 3),
    namespaceRow('agent', 1),
  ];
  const groups = buildConfigGroups(rows, HOME);
  assert.deepEqual(
    groups.map((group) => [group.label, group.origin, group.scope]),
    [
      ['Built-in', 'package', 'user'],
      ['Profile plugin rows', 'package', 'user'],
      ['User (.dsh/skills/)', 'top-level', 'user'],
      ['Project (.dsh/skills/)', 'top-level', 'project'],
    ]
  );
  // Bundled skills and built-in themes share the one Built-in bucket, with the
  // subgroups in kind order.
  const builtin = groups[0];
  assert.deepEqual(
    builtin.subgroups.map((subgroup) => subgroup.label),
    [RESOURCE_KIND_LABELS.skills, RESOURCE_KIND_LABELS.themes]
  );
  assert.deepEqual(
    builtin.subgroups[0].items.map((item) => item.row.source),
    ['bundled']
  );
  // Items inside a subgroup are sorted by display name.
  const namespaces = groups[1].subgroups[0];
  assert.deepEqual(
    namespaces.items.map((item) => item.displayName),
    ['agent', 'llm-pi-ai']
  );
  const userSkills = groups[2].subgroups[0];
  assert.deepEqual(
    userSkills.items.map((item) => item.displayName),
    ['alpha', 'beta']
  );
  assert.equal(namespaces.items[0].row.description, 'config form · revision 1');
  assert.equal(userSkills.items[0].key, 'skills:alpha');
});

test('skills from different roots stay in different groups', () => {
  const custom = skillConfigRow({
    name: 'own-skill',
    source: 'custom',
    path: '/opt/my-skills/own-skill/SKILL.md',
  });
  const groups = buildConfigGroups([userSkill('alpha'), custom], HOME);
  assert.deepEqual(
    groups.map((group) => group.label),
    ['User (.dsh/skills/)', 'User (opt/my-skills/)']
  );
});

// ── flat list and filter ─────────────────────────────────────────────────────

test('flattening emits group, subgroup, then items in render order', () => {
  const entries = flattenConfigGroups(
    buildConfigGroups([userSkill('alpha'), namespaceRow('a')], HOME)
  );
  assert.deepEqual(
    entries.map((entry) => entry.type),
    ['group', 'subgroup', 'item', 'group', 'subgroup', 'item']
  );
  const group = entries[0];
  assert.equal(group.type === 'group' && group.group.label, 'Profile plugin rows');
  const item = entries[5];
  assert.equal(item.type === 'item' && item.item.displayName, 'alpha');
});

test('an empty query keeps every entry', () => {
  const entries = flattenConfigGroups(buildConfigGroups([userSkill('alpha')], HOME));
  assert.equal(filterConfigEntries(entries, '').length, entries.length);
  assert.equal(filterConfigEntries(entries, '   ').length, entries.length);
});

test('a query keeps matching items with their headers above them', () => {
  const entries = flattenConfigGroups(
    buildConfigGroups([userSkill('alpha'), userSkill('beta'), projectSkill('gamma')], HOME)
  );
  const filtered = filterConfigEntries(entries, 'beta');
  assert.deepEqual(
    filtered.map((entry) => entry.type),
    ['group', 'subgroup', 'item']
  );
  const filteredByName = filterConfigEntries(entries, 'GAMMA');
  assert.equal(filteredByName.filter((entry) => entry.type === 'item').length, 1);
  // Two tokens must both match (name plus the group header).
  const byKindAndName = filterConfigEntries(entries, 'skills alpha');
  assert.equal(byKindAndName.filter((entry) => entry.type === 'item').length, 1);
  // A miss leaves nothing at all.
  assert.deepEqual(filterConfigEntries(entries, 'nothing-here'), []);
  // The path is searchable too.
  const byPath = filterConfigEntries(entries, '.dsh/skills');
  assert.ok(byPath.some((entry) => entry.type === 'item'));
});

// ── navigation ────────────────────────────────────────────────────────────────

const entriesOf = (rows: ConfigRow[], home = HOME): ReturnType<typeof flattenConfigGroups> =>
  flattenConfigGroups(buildConfigGroups(rows, home));

test('navigation skips group and subgroup headers', () => {
  const entries = entriesOf([userSkill('alpha'), userSkill('beta')]);
  const first = firstItemIndex(entries);
  assert.equal(entries[first].type, 'item');
  // From the first item, up stays put; down walks over the second item only.
  assert.equal(nextItemIndex(entries, first, -1), first);
  const second = nextItemIndex(entries, first, 1);
  assert.equal(entries[second].type, 'item');
  assert.notEqual(second, first);
  // From the last item, down stays put again.
  assert.equal(nextItemIndex(entries, second, 1), second);
});

test('nearestItemIndex climbs outward and reports an itemless list', () => {
  const entries = entriesOf([userSkill('alpha'), userSkill('beta')]);
  const firstItem = firstItemIndex(entries);
  assert.equal(nearestItemIndex(entries, firstItem), firstItem);
  // From a header above, the nearest resource is the first one.
  assert.equal(nearestItemIndex(entries, firstItem - 1), firstItem);
  assert.equal(nearestItemIndex(entries, 0), firstItem);
  // An out-of-range index inside an itemless list reports no row.
  assert.equal(nearestItemIndex(entriesOf([]), 0), -1);
});

test('the window centres the cursor and clamps at both edges', () => {
  assert.deepEqual(windowRange(5, 4, 12), { start: 0, end: 4 });
  assert.deepEqual(windowRange(0, 40, 12), { start: 0, end: 12 });
  assert.deepEqual(windowRange(20, 40, 12), { start: 14, end: 26 });
  assert.deepEqual(windowRange(39, 40, 12), { start: 28, end: 40 });
  // A nonsensical height still yields a one-line window instead of none.
  assert.deepEqual(windowRange(3, 10, 0), { start: 3, end: 4 });
});

test('the selection anchor survives a refill that re-orders rows', () => {
  const before = entriesOf([userSkill('alpha'), userSkill('beta')]);
  const anchor = selectedItemKey(before, firstItemIndex(before));
  assert.equal(anchor, 'skills:alpha');
  assert.equal(selectedItemKey(before, 0), undefined);
  // A refill that puts a bundled skill on top moves alpha further down.
  const after = entriesOf([bundledSkill('zz'), userSkill('alpha')]);
  const restored = after[indexOfItemKey(after, anchor)];
  assert.equal(restored.type === 'item' && restored.item.key, 'skills:alpha');
  // A vanished anchor falls back to the first row rather than an index error.
  assert.equal(indexOfItemKey(after, 'skills:gone'), firstItemIndex(after));
  assert.equal(indexOfItemKey(after, undefined), firstItemIndex(after));
});

test('rows are counted per source kind for the footer', () => {
  assert.deepEqual(
    countRowsByKind([userSkill('a'), namespaceRow('b'), ...builtinThemeRows(['default'])]),
    {
      settings: 1,
      skills: 1,
      themes: 1,
    }
  );
});

// ── component ────────────────────────────────────────────────────────────────

const browser = (
  rows: ConfigRow[],
  options: {
    notices?: string[];
    onSelect?: (row: ConfigRow) => void;
    onCancel?: () => void;
    onExit?: () => void;
    maxVisible?: number;
  } = {}
): ConfigSelectorComponent =>
  new ConfigSelectorComponent({
    rows,
    home: HOME,
    ...(options.notices === undefined ? {} : { notices: options.notices }),
    ...(options.maxVisible === undefined ? {} : { maxVisible: options.maxVisible }),
    onSelect: options.onSelect ?? (() => {}),
    onCancel: options.onCancel ?? (() => {}),
    onExit: options.onExit ?? (() => {}),
  });

test('the browser renders the grouped tree with its hints', () => {
  const component = browser([
    userSkill('alpha'),
    namespaceRow('llm-pi-ai', 3),
    ...builtinThemeRows(['default']),
  ]);
  const shown = plain(component);
  assert.match(shown, /Configuration browser/);
  assert.match(shown, /cordis\.patch\.yml/);
  assert.match(shown, /Profile plugin rows/);
  assert.match(shown, /Config namespaces/);
  assert.match(shown, /llm-pi-ai/);
  assert.match(shown, /config form · revision 3/);
  assert.match(shown, /User \(\.dsh\/skills\/\)/);
  assert.match(shown, /Built-in/);
  assert.match(shown, /Skills/);
  assert.match(shown, /Themes/);
  assert.match(shown, /3 shown/);
});

test('the cursor walks resources only and never lands on a header', () => {
  const component = browser([userSkill('alpha'), userSkill('beta')]);
  const down = key('tui.select.down');
  const up = key('tui.select.up');
  component.handleInput(down);
  assert.equal(component.selectedRow()?.id, 'beta');
  component.handleInput(down);
  // Past the last row the cursor stays instead of wrapping onto a header.
  assert.equal(component.selectedRow()?.id, 'beta');
  component.handleInput(up);
  assert.equal(component.selectedRow()?.id, 'alpha');
  component.handleInput(up);
  assert.equal(component.selectedRow()?.id, 'alpha');
});

test('typing searches, and escape clears the query before closing', () => {
  let closed = 0;
  const component = browser([userSkill('alpha'), userSkill('beta')], {
    onCancel: () => {
      closed += 1;
    },
  });
  for (const char of 'beta') component.handleInput(char);
  const shown = plain(component);
  assert.match(shown, /beta/);
  assert.doesNotMatch(shown, /alpha/);
  assert.equal(component.selectedRow()?.id, 'beta');
  // Escape first clears the query…
  component.handleInput(key('app.interrupt'));
  assert.match(plain(component), /alpha/);
  assert.equal(closed, 0);
  // …and only then closes the panel.
  component.handleInput(key('app.interrupt'));
  assert.equal(closed, 1);
});

test('enter activates the row under the cursor', () => {
  const selected: ConfigRow[] = [];
  const component = browser([namespaceRow('llm-pi-ai'), ...builtinThemeRows(['default'])], {
    onSelect: (row) => selected.push(row),
  });
  // The Built-in group sorts before the profile rows, so the theme is first.
  assert.equal(component.selectedRow()?.id, 'default');
  component.handleInput(key('tui.select.down'));
  assert.equal(component.selectedRow()?.id, 'llm-pi-ai');
  component.handleInput(key('tui.select.confirm'));
  assert.deepEqual(
    selected.map((row) => row.id),
    ['llm-pi-ai']
  );
});

test('ctrl+c hands the whole overlay stack to the exit callback', () => {
  let exited = 0;
  const component = browser([userSkill('alpha')], {
    onExit: () => {
      exited += 1;
    },
  });
  component.handleInput(key('app.clear'));
  assert.equal(exited, 1);
});

test('skill rows arriving late are merged in without losing the cursor', () => {
  const component = browser([namespaceRow('agent'), namespaceRow('llm-pi-ai')]);
  assert.equal(component.selectedRow()?.id, 'agent');
  component.setRows([namespaceRow('agent'), namespaceRow('llm-pi-ai'), userSkill('alpha')]);
  assert.equal(component.selectedRow()?.id, 'agent');
  assert.match(plain(component), /3 shown/);
  assert.match(plain(component), /User \(\.dsh\/skills\/\)/);
  // A refill can also shrink the list.
  component.setRows([namespaceRow('agent')]);
  assert.equal(component.selectedRow()?.id, 'agent');
  assert.match(plain(component), /1 shown/);
});

test('a source that could not be read is reported as a notice on the panel', () => {
  const component = browser([userSkill('alpha')], {
    notices: ['Skills unavailable — the skills registry is not loaded yet.'],
  });
  assert.match(plain(component), /Skills unavailable/);
});

test('the list window shows a scroll indicator once rows overflow', () => {
  const rows = Array.from({ length: 30 }, (_, index) =>
    userSkill(`skill-${String(index).padStart(2, '0')}`)
  );
  const component = browser(rows, { maxVisible: 6 });
  const shown = plain(component);
  assert.match(shown, /\(1\/30\)/);
  // Exactly the window size of resources is on screen, not all thirty.
  const rendered = shown.split('\n').filter((line) => line.includes('skill-'));
  assert.equal(rendered.length, 4);
  assert.match(shown, /skill-00/);
  assert.doesNotMatch(shown, /skill-29/);

  // Walking to the last row scrolls the window along with the cursor.
  const down = key('tui.select.down');
  for (let step = 0; step < 29; step += 1) component.handleInput(down);
  const bottom = plain(component);
  assert.match(bottom, /\(30\/30\)/);
  assert.match(bottom, /skill-29/);
  assert.doesNotMatch(bottom, /skill-00/);
  assert.equal(bottom.split('\n').filter((line) => line.includes('skill-')).length, 6);
});
