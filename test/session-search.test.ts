import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import {
  filterAndSortSessions,
  matchSession,
  parseSearchQuery,
  type SessionRecord,
} from '../src/interactive-mode/components/session-selector-search.ts';

function session(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 'sess-1',
    title: 'Fix login flow',
    directory: '/work/app',
    archived: false,
    pinned: false,
    modified: 1_000,
    messageCount: 2,
    ...overrides,
  };
}

test('the advertised re: mode really runs a regex', () => {
  const parsed = parseSearchQuery('re:^fix');
  assert.equal(parsed.mode, 'regex');
  assert.equal(parsed.error, undefined);
  assert.equal(matchSession(session(), parsed).matches, true);
  assert.equal(matchSession(session({ title: 'refix' }), parsed).matches, false);
});

test('an invalid regex matches nothing instead of throwing', () => {
  const parsed = parseSearchQuery('re:([unclosed');
  assert.equal(parsed.error !== undefined, true);
  assert.equal(matchSession(session(), parsed).matches, false);
  assert.deepEqual(filterAndSortSessions([session()], 're:([unclosed', 'relevance'), []);
});

test('quoted phrases keep their spaces; plain tokens split on whitespace', () => {
  const phrase = parseSearchQuery('"login flow"');
  assert.deepEqual(phrase.tokens, [{ kind: 'phrase', value: 'login flow' }]);
  assert.equal(matchSession(session(), phrase).matches, true);
  // The unquoted spelling is AND-ed as tokens — the space is not swallowed.
  const tokens = parseSearchQuery('login flow');
  assert.deepEqual(tokens.tokens, [
    { kind: 'fuzzy', value: 'login' },
    { kind: 'fuzzy', value: 'flow' },
  ]);
  assert.equal(matchSession(session(), tokens).matches, true);
  assert.equal(matchSession(session({ title: 'login only' }), tokens).matches, false);
});
