import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import {
  chainId,
  chainByName,
  normalizeChains,
  parseLinkList,
  buildChainEdit,
  parseChainSetLinks,
  evaluateAdd,
  parseChainAdd,
  intersectCapabilities,
  decideLink,
  isAdvanceable,
} from '../src/runtime/custom-providers/ofm-provider/chains.ts';

/**
 * Behavior contracts for the chain editor parsers and the link decision.
 *
 * These are the functions a user's typed input flows through before anything
 * touches the registry, plus the routing decision itself. Written RED before
 * the Q-1 extraction so a mis-split handler fails here, not in a session.
 */

test('chainId: a stable, URL-safe id from a display name', () => {
  assert.equal(chainId('My Chain'), 'chain:my-chain');
  assert.equal(chainId('  '), '');
});

test('normalizeChains: every stored field is untrusted', () => {
  const chains = normalizeChains([
    null,
    'not-an-object',
    { name: '', models: ['kilo/a'] },
    { name: 'good', models: ['ofm-kilo/a', 'ofm-kilo/a', 'not-a-link', 'chain:good'] },
    { name: 'good', models: ['ofm-kilo/b'] },
    { name: 'empty-links', models: [] },
    { name: 'typo', strategy: 'round-robinn', stickyLimit: '99', models: ['kilo/a'] },
  ]);
  assert.equal(chains.length, 2, `expected good + typo, got: ${JSON.stringify(chains)}`);
  assert.deepEqual(chains[0].models, ['ofm-kilo/a'], 'dedupe, drop dead, drop self-link');
  assert.equal(chains[1].strategy, 'fallback', 'an unknown strategy falls back');
  assert.equal(chains[1].stickyLimit, 16, 'the sticky window is clamped');
  assert.equal(chains[0].enabled, true);
});

test('normalizeChains: a chain can never route to itself', () => {
  const chains = normalizeChains([{ name: 'self', models: ['chain:self', 'ofm-kilo/a'] }]);
  assert.deepEqual(chains[0].models, ['ofm-kilo/a']);
});

test('chainByName: finds by id, id-from-name, or display name', () => {
  const chains = normalizeChains([{ name: 'My Chain', models: ['ofm-kilo/a'] }]);
  assert.ok(chainByName(chains, 'chain:my-chain'));
  assert.ok(chainByName(chains, 'my-chain'));
  assert.ok(chainByName(chains, 'My Chain'));
  assert.equal(chainByName(chains, 'nope'), undefined);
});

test('parseLinkList: one per line or pipe-separated, comments dropped', () => {
  assert.deepEqual(parseLinkList('ofm-kilo/a | ofm-kilo/b').links, ['ofm-kilo/a', 'ofm-kilo/b']);
  assert.deepEqual(parseLinkList('# c\nofm-kilo/a\nofm-kilo/b').links, [
    'ofm-kilo/a',
    'ofm-kilo/b',
  ]);
  const bad = parseLinkList('ofm-kilo/a | ofm-kilo/b | not a link');
  assert.equal(bad.bad, 'not a link', 'the first non-link field is named');
});

test('buildChainEdit: preserves the id, falls back on a typo, clamps sticky', () => {
  const current = normalizeChains([
    { name: 'C', models: ['ofm-kilo/a'], strategy: 'fallback', stickyLimit: 3 },
  ])[0];
  const edited = buildChainEdit({
    current,
    name: '  ',
    links: ['ofm-kilo/b', 'ofm-kilo/c'],
    strategy: 'nonsense',
    stickyLimit: 99,
  });
  assert.equal(edited.chain.id, current.id, 'the id is preserved');
  assert.equal(edited.chain.name, 'C', 'a blank name keeps the old one');
  assert.deepEqual(edited.chain.models, ['ofm-kilo/b', 'ofm-kilo/c']);
  assert.equal(edited.chain.strategy, 'fallback');
  assert.equal(edited.chain.stickyLimit, 16);
  assert.deepEqual(buildChainEdit({ current: null }), { error: 'no such chain' });
});

test('parseChainSetLinks: the keyword shares the first field with the id', () => {
  const parsed = parseChainSetLinks('my-chain links ofm-kilo/a | ofm-kilo/b');
  assert.deepEqual(parsed, { target: 'my-chain', models: ['ofm-kilo/a', 'ofm-kilo/b'] });
  assert.ok(parseChainSetLinks('nonsense').error);
  assert.ok(parseChainSetLinks('id links not-a-link').error);
});

test('evaluateAdd: an add whose links all fail is refused', () => {
  const result = evaluateAdd({ models: ['ofm-kilo/ghost'] }, () => false);
  assert.equal(result.ok, false);
  assert.match(result.error ?? '', /no link resolves/);
  const partial = evaluateAdd(
    { models: ['ofm-kilo/a', 'ofm-kilo/ghost'] },
    (a) => a === 'ofm-kilo/a',
  );
  assert.equal(partial.ok, true);
  assert.deepEqual(partial.live, ['ofm-kilo/a']);
  assert.deepEqual(partial.dead, ['ofm-kilo/ghost']);
  const thrown = evaluateAdd({ models: ['ofm-kilo/a'] }, () => {
    throw new Error('registry down');
  });
  assert.equal(thrown.ok, false, 'a throwing resolver counts as dead, never as live');
});

test('parseChainAdd: the trailing strategy field is consumed only with 2+ links', () => {
  const parsed = parseChainAdd('My Chain | ofm-kilo/a | ofm-kilo/b | round-robin:3');
  assert.deepEqual(parsed, {
    name: 'My Chain',
    models: ['ofm-kilo/a', 'ofm-kilo/b'],
    strategy: 'round-robin',
    stickyLimit: 3,
  });
  // With a single link field the strategy-looking field is a link (and refused).
  const single = parseChainAdd('Chain | round-robin');
  assert.ok(single.error, 'a lone strategy field must be refused as a link');
  assert.ok(parseChainAdd('only-name').error);
  assert.ok(parseChainAdd('Chain | not-a-link').error);
  const trailing = parseChainAdd('Chain | ofm-kilo/a |  ');
  assert.deepEqual(trailing.models, ['ofm-kilo/a'], 'trailing empty fields are dropped');
});

test('intersectCapabilities: the honest minimum, never the union', () => {
  const models = [
    {
      input: ['text', 'image'],
      contextWindow: 200000,
      maxTokens: 32000,
      thinkingLevelMap: { low: 'low', off: null },
    },
    {
      input: ['text'],
      contextWindow: 128000,
      maxTokens: 8000,
      thinkingLevelMap: { low: null, off: null },
    },
  ];
  const caps = intersectCapabilities(models);
  assert.deepEqual(caps.input, ['text'], 'vision only when every link has it');
  assert.equal(caps.contextWindow, 128000);
  assert.equal(caps.maxTokens, 8000);
  assert.deepEqual(caps.thinkingLevels, ['off']);
});

test('isAdvanceable: context overflow is compaction work, not the chain’s', () => {
  // The guard reads the error text — that is where the overflow report lands.
  assert.equal(isAdvanceable({ errorMessage: 'context length exceeded' }), false);
  assert.equal(isAdvanceable({ errorMessage: 'context window overflow' }), false);
  assert.equal(isAdvanceable({ stopReason: 'aborted' }), false);
  assert.equal(isAdvanceable({ errorMessage: 'quota exhausted' }), true);
  assert.equal(isAdvanceable(null), false);
});

test('decideLink: a continuation answers with the model that answered last', () => {
  const members = [
    { provider: 'ofm-kilo', id: 'a' },
    { provider: 'ofm-kilo', id: 'b' },
  ];
  const decision = decideLink({
    chain: { strategy: 'fallback', stickyLimit: 1 },
    members,
    request: {
      reason: 'continuation',
      messages: [{ role: 'assistant', provider: 'ofm-kilo', model: 'b', stopReason: 'stop' }],
      state: { index: 0, cursor: 0, windowTurn: 0, turn: 0, walks: 0 },
    },
  });
  assert.equal(decision.index, 1, 'the continuation must stay on the answering link');
});

test('decideLink: round-robin walks the cursor inside the sticky window', () => {
  const members = [
    { provider: 'ofm-kilo', id: 'a' },
    { provider: 'ofm-kilo', id: 'b' },
  ];
  const chain = { strategy: 'round-robin', stickyLimit: 2 };
  // `previous` confirms the chain's own last pick, so the dead-pick walk stays
  // out of the way and the sticky window is what moves the cursor.
  const previous = { model: members[0] };
  const base = {
    reason: 'user',
    messages: [],
    previous,
    state: { index: 0, cursor: 0, windowTurn: 0, turn: 0, walks: 0 },
  };
  const first = decideLink({ chain, members, request: { ...base } });
  assert.equal(first.index, 0);
  const second = decideLink({ chain, members, request: { ...base, state: first.state } });
  assert.equal(second.index, 0, 'the sticky window holds the cursor for 2 turns');
  const third = decideLink({ chain, members, request: { ...base, state: second.state } });
  assert.equal(third.index, 1, 'the window expired, the cursor advanced');
});

test('decideLink: a dead last pick walks forward exactly once per failure', () => {
  const members = [
    { provider: 'ofm-kilo', id: 'a' },
    { provider: 'ofm-kilo', id: 'b' },
  ];
  const chain = { strategy: 'fallback', stickyLimit: 1 };
  const decision = decideLink({
    chain,
    members,
    request: {
      reason: 'retry',
      messages: [],
      failed: { model: members[0], message: { errorMessage: 'quota exhausted' } },
      state: { index: 0, cursor: 0, windowTurn: 0, turn: 0, walks: 0, lastPick: 'ofm-kilo/a' },
    },
  });
  assert.equal(decision.index, 1, 'a retry after a failure moves to the next link');
  assert.equal(decision.state.walks, 1);
});
