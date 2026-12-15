import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { stripVTControlCharacters } from 'node:util';
import { visibleWidth } from '@earendil-works/pi-tui';
import {
  formatGutter,
  pairChanges,
  replaceTabs,
  wordSegments,
  WORD_DIFF_LIMITS,
  detailDiff,
} from '../src/interactive-mode/detail.ts';
import { fg, inverse } from '../src/interactive-mode/theme/theme.ts';

const RESET = '\x1b[39m';
/** The opening escape a theme token emits: `theme.fg` wraps text as open + text + reset. */
const tokenOpen = (styled: (text: string) => string): string => styled('').slice(0, -RESET.length);

const plain = (lines: readonly string[]): string[] => lines.map(stripVTControlCharacters);

test('word segments mark only the words that changed', () => {
  const { removed, added } = wordSegments('const x = 1;', 'const xy = 2;');
  assert.deepEqual(removed, [
    { kind: 'same', value: 'const ' },
    { kind: 'del', value: 'x' },
    { kind: 'same', value: ' = ' },
    { kind: 'del', value: '1' },
    { kind: 'same', value: ';' },
  ]);
  assert.deepEqual(added, [
    { kind: 'same', value: 'const ' },
    { kind: 'add', value: 'xy' },
    { kind: 'same', value: ' = ' },
    { kind: 'add', value: '2' },
    { kind: 'same', value: ';' },
  ]);
});

test('word segments keep shared indentation and whitespace-only edits plain', () => {
  const { removed, added } = wordSegments('  if (x) {', '    if (x) {');
  assert.ok(removed.every((part) => part.kind === 'same'));
  assert.ok(added.every((part) => part.kind === 'same'));
  // Whitespace-only edits read as shared text, so both rows keep plain
  // indentation instead of highlighting it.
  assert.ok(
    removed
      .map((part) => part.value)
      .join('')
      .startsWith('  '),
  );
  assert.equal(added.map((part) => part.value).join(''), '    if (x) {');
});

test('line pairing gives word segments to both sides of a replaced line', () => {
  const rows = pairChanges([
    { kind: 'same', text: 'keep', line: 1 },
    { kind: 'del', text: 'old', line: 2 },
    { kind: 'add', text: 'new', line: 2 },
  ]);
  assert.deepEqual(
    rows.map((row) => row.kind),
    ['same', 'del', 'add'],
  );
  assert.equal(rows[0].words, undefined);
  assert.equal(rows[1].words?.removed[0].value, 'old');
  assert.equal(rows[1].words?.added[0].value, 'new');
  assert.deepEqual(rows[2].words, rows[1].words);
  // A second removed line after an added one starts a new region: unpairable.
  const stale = pairChanges([
    { kind: 'del', text: 'a', line: 1 },
    { kind: 'add', text: 'b', line: 1 },
    { kind: 'del', text: 'c', line: 2 },
  ]);
  assert.deepEqual(
    stale.map((row) => row.kind),
    ['del', 'add', 'del'],
  );
  assert.equal(stale[2].words, undefined);
});

test('pure add and pure remove lines keep their own line numbers and stay plain', () => {
  const added = pairChanges([
    { kind: 'add', text: 'first', line: 1 },
    { kind: 'add', text: 'second', line: 2 },
  ]);
  assert.deepEqual(
    added.map((row) => [row.kind, row.line, row.words]),
    [
      ['add', 1, undefined],
      ['add', 2, undefined],
    ],
  );
  const removed = pairChanges([
    { kind: 'del', text: 'gone', line: 7 },
    { kind: 'del', text: 'also gone', line: 8 },
  ]);
  assert.deepEqual(
    removed.map((row) => [row.kind, row.line]),
    [
      ['del', 7],
      ['del', 8],
    ],
  );
  assert.ok(removed.every((row) => row.words === undefined));
});

test('tabs normalize to three spaces before rows are rendered', () => {
  assert.equal(replaceTabs('\tif (x) {'), '   if (x) {');
  assert.equal(replaceTabs('\t\tvalue = 1;'), '      value = 1;');
  assert.equal(replaceTabs('\tx', 2), '  x');
  assert.equal(replaceTabs('no tabs'), 'no tabs');
  const rows = detailDiff(
    [{ path: 'tabbed.ts', oldText: '\tif (x) {\n\t\ty = 1;', newText: '\tif (x) {\n\t\ty = 2;' }],
    80,
  );
  for (const line of rows) assert.ok(!line.includes('\t'));
  assert.ok(plain(rows).some((line) => line.includes('   if (x) {')));
});

test('gutter formats a padded line number after the sign', () => {
  assert.equal(formatGutter('-', 3, 2), '- 3 ');
  assert.equal(formatGutter('+', 12, 2), '+12 ');
  assert.equal(formatGutter(' ', 1, 4), '    1 ');
  assert.equal(formatGutter('-', 123, 2), '-123 ');
  const rows = plain(
    detailDiff([{ path: 'a.ts', oldText: 'keep\nold', newText: 'keep\nnew' }], 80),
  );
  assert.ok(rows.some((line) => line.includes('│  1 keep')));
  assert.ok(rows.some((line) => line.includes('│ -2 old')));
  assert.ok(rows.some((line) => line.includes('│ +2 new')));
});

test('detail diff emphasizes changed words in inverse and colors rows with the diff tokens', () => {
  const rows = detailDiff(
    [{ path: 'a.ts', oldText: 'const x = 1;', newText: 'const xy = 2;' }],
    80,
  );
  for (const line of rows) assert.ok(visibleWidth(line) <= 80);
  assert.ok(rows.some((line) => line.includes(inverse('x'))));
  assert.ok(rows.some((line) => line.includes(inverse('1'))));
  assert.ok(rows.some((line) => line.includes(inverse('xy'))));
  assert.ok(rows.some((line) => line.includes(inverse('2'))));
  assert.ok(rows.every((line) => !line.includes(inverse('const '))));
  // Theme tokens, not hardcoded escapes.
  const removedOpen = tokenOpen(fg.toolDiffRemoved);
  const addedOpen = tokenOpen(fg.toolDiffAdded);
  assert.ok(rows.some((line) => line.includes(removedOpen + '-1 ')));
  assert.ok(rows.some((line) => line.includes(addedOpen + '+1 ')));
  assert.ok(rows.every((line) => !line.includes(removedOpen + '+1 ')));
});

test('rows without a counterpart stay plain: new files, deleted files, renames', () => {
  const created = detailDiff([{ path: 'new.ts', oldText: null, newText: 'one\ntwo' }], 80);
  assert.ok(plain(created).every((line) => !line.includes('-')));
  assert.ok(created.every((line) => !line.includes(inverse('one'))));
  assert.ok(plain(created).some((line) => line.includes('+1 one')));
  const untouched = detailDiff([{ path: 'same.ts', oldText: 'x', newText: 'x' }], 80);
  assert.ok(plain(untouched).every((line) => !line.includes('-')));
  assert.ok(untouched.every((line) => !line.includes('\x1b[7m')));
});

test('long lines skip the word diff but still render within the width', () => {
  const long = detailDiff(
    [
      {
        path: 'long.ts',
        oldText: 'a'.repeat(WORD_DIFF_LIMITS.maxLineChars + 1),
        newText: 'b'.repeat(2),
      },
    ],
    80,
  );
  assert.ok(long.length > 1);
  assert.ok(long.every((line) => !line.includes('\x1b[7m')));
  assert.ok(long.every((line) => visibleWidth(line) <= 80));
});

test('rewrites past the line-cell budget degrade to plain rows and stay capped', () => {
  const before = Array.from({ length: 600 }, (_, index) => `old line ${index}`).join('\n');
  const after = Array.from({ length: 600 }, (_, index) => `new line ${index}`).join('\n');
  const rows = detailDiff([{ path: 'huge.ts', oldText: before, newText: after }], 80);
  assert.ok(rows.every((line) => !line.includes('\x1b[7m')));
  assert.ok(rows.length <= 401);
  assert.ok(plain(rows).some((line) => line.includes('lines omitted')));
});

test('the intra-line highlight budget stops after the configured number of pairs', () => {
  const count = WORD_DIFF_LIMITS.maxPairs + 20;
  const changes = [
    ...Array.from({ length: count }, (_, index): { kind: 'del'; text: string; line: number } => ({
      kind: 'del',
      text: `const value${index} = ${index};`,
      line: index + 1,
    })),
    ...Array.from({ length: count }, (_, index): { kind: 'add'; text: string; line: number } => ({
      kind: 'add',
      text: `const renamed${index} = ${index};`,
      line: index + 1,
    })),
  ];
  const rows = pairChanges(changes);
  assert.equal(rows.length, count * 2);
  assert.equal(rows.filter((row) => row.words !== undefined).length, WORD_DIFF_LIMITS.maxPairs * 2);
  // The surplus rows are still rendered, just without word highlighting.
  assert.ok(rows.slice(WORD_DIFF_LIMITS.maxPairs * 2).every((row) => row.words === undefined));
});

test('every changed line of a small rewrite highlights its words', () => {
  const oldText = 'const a = 1;\nconst b = 2;\nconst c = 3;';
  const newText = 'const a = 10;\nconst b = 2;\nconst c = 30;';
  const rows = detailDiff([{ path: 'small.ts', oldText, newText }], 80);
  const highlighted = rows.filter((line) => line.includes('\x1b[7m'));
  assert.equal(highlighted.length, 4);
  assert.ok(rows.every((line) => visibleWidth(line) <= 80));
});

test('a narrow terminal keeps every diff row inside its width', () => {
  const oldText = 'alpha beta gamma delta epsilon zeta eta theta';
  const newText = 'alpha beta gamma delta epsilon zeta eta THETA';
  const rows = detailDiff([{ path: 'n.ts', oldText, newText }], 34);
  assert.ok(rows.every((line) => visibleWidth(line) <= 34));
  assert.ok(plain(rows).some((line) => line.includes('-1 alpha beta gamma delta')));
  assert.ok(plain(rows).some((line) => line.includes('  epsilon zeta eta THETA')));
});

test('content that already carries ANSI escapes passes through unharmed', () => {
  const rows = detailDiff(
    [
      {
        path: 'ansi.ts',
        oldText: '\u001b[31mred\u001b[39m one',
        newText: '\u001b[31mred\u001b[39m two',
      },
    ],
    80,
  );
  assert.ok(rows.every((line) => visibleWidth(line) <= 80));
  assert.ok(rows.some((line) => line.includes('\u001b[31m')));
  assert.ok(plain(rows).some((line) => line.includes('-1 red one')));
  assert.ok(plain(rows).some((line) => line.includes('+1 red two')));
});

test('existing detail consumers still see labelled rows and plain context lines', () => {
  const labelled = detailDiff(
    [{ path: 'src/main.ts', oldText: 'keep\nold', newText: 'keep\nnew' }],
    80,
  );
  assert.ok(plain(labelled).some((line) => line.includes('Diff src/main.ts')));
  const unlabelled = detailDiff(
    [{ path: 'src/main.ts', oldText: 'keep\nold', newText: 'keep\nnew' }],
    80,
    false,
  );
  assert.ok(plain(unlabelled).every((line) => !line.includes('Diff src/main.ts')));
  assert.equal(plain(unlabelled).length, 3);
});
