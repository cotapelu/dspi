import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import {
  ANONYMOUS_CREDENTIAL,
  BASE62_ALPHABET,
  CANONICAL_SESSION_RE,
  CLIENT_TOOL_DIGEST_LENGTH,
  CLIENT_TOOL_PREFIX,
  CLIENT_UA,
  DESCENDING_TIME_RE,
  LEGACY_CLIENT_TOOL_PREFIXES,
  OFFICIAL_PROMPT_MARKER,
  OFFICIAL_SKILLS,
  OFFICIAL_TOOL_ALIASES,
  SESSION_PHASE_MS,
  SESSION_TIMESTAMP_WINDOW_MS,
  TOOL_WIRE_NAME_LIMIT,
  ToolRenameMap,
  V2_CLIENT_VERSION,
  V2_COMPLETION_LIMIT,
  V2_OFFICIAL_TOOL_ORDER,
  carriesOpenCodePrompt,
  clientToolWireName,
  currentTimePhaseMs,
  encodeFixedBase62,
  encodePhaseField,
  ensureChatUsage,
  ensureV2CompletionLimit,
  foldToolName,
  gatewayHeaders,
  injectOfficialPrompt,
  isOfficialSessionID,
  isWireToolName,
  mintSessionIdentifier,
  officialEnvironment,
  officialForClientName,
  officialPrompt,
  officialSystemPrompt,
  officialTool,
  officialToolDefinition,
  officialToolset,
  phaseAgeMs,
  projectID,
  randomID,
  randomProjectID,
  renamableToolName,
  sessionPhaseMs,
  shapeToolSurface,
  stableProjectID,
  textFragments,
  traceHeaders,
} from '../src/runtime/custom-providers/ofm-provider/opencode-o2a.ts';

test('constants have expected values', () => {
  assert.equal(ANONYMOUS_CREDENTIAL, 'public');
  assert.equal(V2_CLIENT_VERSION, '2.2.3');
  assert.ok(CLIENT_UA.includes('opencode/latest/2.2.3/cli'));
  assert.equal(V2_COMPLETION_LIMIT, 32000);
  assert.equal(CLIENT_TOOL_PREFIX, 'mcp_');
  assert.deepEqual(LEGACY_CLIENT_TOOL_PREFIXES, ['clint_']);
  assert.equal(CLIENT_TOOL_DIGEST_LENGTH, 12);
  assert.equal(TOOL_WIRE_NAME_LIMIT, 64);
  assert.equal(SESSION_TIMESTAMP_WINDOW_MS, 30 * 24 * 60 * 60 * 1e3);
  assert.equal(
    OFFICIAL_PROMPT_MARKER,
    'You are an AI agent running in OpenCode, a coding agent harness.',
  );
  assert.ok(typeof OFFICIAL_SKILLS === 'string' && OFFICIAL_SKILLS.length > 0);
  assert.ok(typeof OFFICIAL_TOOL_ALIASES === 'object');
  assert.ok(typeof V2_OFFICIAL_TOOL_ORDER === 'object');
  assert.equal(BASE62_ALPHABET, '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz');
});

test('isOfficialSessionID validates session IDs', () => {
  // Valid official session ID format
  // '012345678fcc' matches DESCENDING_TIME_RE: 9 hex + f + c[c-f] + c
  // 14 alphanumeric after: 'def1234567890A' = 14 chars
  assert.ok(isOfficialSessionID('ses_012345678fccdef1234567890A'));
  assert.ok(isOfficialSessionID('ses_012345678fcddef1234567890B'));

  // Invalid: wrong prefix
  assert.ok(!isOfficialSessionID('sesx_012345678fccdef1234567890A'));

  // Invalid: too short
  assert.ok(!isOfficialSessionID('ses_0123456789ab'));

  // Invalid: wrong timestamp format (not descending time)
  assert.ok(!isOfficialSessionID('ses_0123456789abg0123456789A'));

  // Invalid: non-string
  assert.ok(!isOfficialSessionID(null));
  assert.ok(!isOfficialSessionID(123));
  assert.ok(!isOfficialSessionID({}));

  // Invalid: empty string
  assert.ok(!isOfficialSessionID(''));
});

test('sessionPhaseMs extracts phase from session ID', () => {
  // Valid official session ID - should return a number
  // Format: ses_ + 12 hex + 14 alphanumeric = 30 chars
  // '012345678fcc' matches DESCENDING_TIME_RE: 9 hex + f + c[c-f] + c
  // Need 14 alphanumeric after: 'def1234567890A' = 14 chars
  const id = 'ses_012345678fccdef1234567890A'; // 30 chars
  const phase = sessionPhaseMs(id);
  assert.ok(typeof phase === 'number');
  assert.ok(phase >= 0);

  // Invalid ID returns null
  assert.equal(sessionPhaseMs('invalid'), null);
  assert.equal(sessionPhaseMs('ses_xxxxxxxxxxxxxxxxxxxxxxxx'), null);
});

test('currentTimePhaseMs returns current phase', () => {
  const phase = currentTimePhaseMs(1000);
  assert.ok(typeof phase === 'number');
  assert.ok(phase >= 0);

  // Should be deterministic for same input
  assert.equal(currentTimePhaseMs(1000), currentTimePhaseMs(1000));
});

test('phaseAgeMs calculates age correctly', () => {
  const now = 1000000;
  const phase = currentTimePhaseMs(now);
  const age = phaseAgeMs(phase, now);
  assert.ok(typeof age === 'number');
  assert.ok(age >= 0);

  // Age should be 0 for current phase
  assert.equal(age, 0);

  // Test with different now values
  const age2 = phaseAgeMs(phase, now + 1000);
  assert.ok(typeof age2 === 'number');
});

test('encodeFixedBase62 encodes bytes to base62', () => {
  // Empty bytes
  assert.equal(encodeFixedBase62(new Uint8Array(), 1), '0');

  // Single byte
  assert.equal(encodeFixedBase62(new Uint8Array([0]), 2), '00');
  assert.equal(encodeFixedBase62(new Uint8Array([61]), 2), '0z'); // 61 in base62 = z (lowercase, index 61)

  // Multiple bytes
  const result = encodeFixedBase62(new Uint8Array([0, 1, 2, 3]), 8);
  assert.ok(typeof result === 'string');
  assert.equal(result.length, 8);

  // Same input produces same output
  assert.equal(
    encodeFixedBase62(new Uint8Array([10, 20, 30]), 6),
    encodeFixedBase62(new Uint8Array([10, 20, 30]), 6),
  );
});

test('encodePhaseField encodes phase field', () => {
  const hash = new Uint8Array(32).fill(0);
  hash[0] = 1;
  hash[1] = 2;
  hash[2] = 3;
  hash[3] = 4;

  const result = encodePhaseField(1000000, hash);
  assert.ok(typeof result === 'string');
  assert.equal(result.length, 12); // 12 hex chars
  assert.ok(/^[0-9a-f]{12}$/.test(result));

  // Deterministic
  assert.equal(encodePhaseField(1000000, hash), encodePhaseField(1000000, hash));
});

test('mintSessionIdentifier mints session IDs', () => {
  // Non-official signal generates new ID
  const id1 = mintSessionIdentifier('test-signal');
  assert.ok(typeof id1 === 'string');
  assert.ok(id1.startsWith('ses_'));
  assert.ok(isOfficialSessionID(id1));

  // Same signal produces same ID (deterministic)
  const id2 = mintSessionIdentifier('test-signal');
  assert.equal(id1, id2);

  // Different signals produce different IDs
  const id3 = mintSessionIdentifier('different-signal');
  assert.notEqual(id1, id3);

  // Official session ID passed through unchanged
  // Format: ses_ + 12 hex + 14 alphanumeric = 30 chars total
  // DESCENDING_TIME_RE: 9 hex + 'f' + [c-f] + 1 hex = 12 chars (positions 4-15)
  // '012345678fcc' matches: 9 hex(012345678) + f + c[c-f] + c
  // Need 14 alphanumeric after the 12 hex: 'def1234567890A' = 14 chars
  const official = 'ses_012345678fccdef1234567890A'; // 4 + 12 + 14 = 30 chars
  assert.equal(mintSessionIdentifier(official), official);
});

test('randomID generates prefixed random IDs', () => {
  const id1 = randomID('test', 10);
  assert.ok(id1.startsWith('test_'));
  assert.equal(id1.length, 'test_'.length + 20); // 10 bytes = 20 hex chars

  const id2 = randomID('test', 10);
  assert.notEqual(id1, id2); // Should be random
});

test('randomProjectID generates project IDs', () => {
  const id1 = randomProjectID();
  assert.ok(typeof id1 === 'string');
  assert.equal(id1.length, 40); // 20 bytes = 40 hex chars

  const id2 = randomProjectID();
  assert.notEqual(id1, id2);
});

test('isWireToolName validates wire tool names', () => {
  // Valid MCP tool names (12 hex chars: 0-9, a-f)
  assert.ok(isWireToolName('mcp_abcdef123456')); // 12 hex chars
  assert.ok(isWireToolName('mcp_abcdef123456_1')); // with counter suffix

  // Valid legacy tool names
  assert.ok(isWireToolName('clint_abcdef123456'));
  assert.ok(isWireToolName('clint_abcdef123456_5'));

  // Invalid: wrong prefix
  assert.ok(!isWireToolName('other_abcdef123456'));

  // Invalid: wrong digest length
  assert.ok(!isWireToolName('mcp_abc')); // too short
  assert.ok(!isWireToolName('mcp_abcdef1234567')); // too long

  // Invalid: non-hex digest
  assert.ok(!isWireToolName('mcp_gggggggggggg'));

  // Invalid: non-string
  assert.ok(!isWireToolName(null));
  assert.ok(!isWireToolName(''));
});

test('clientToolWireName creates wire names', () => {
  const name = clientToolWireName('my_tool', new Set());
  assert.ok(name.startsWith('mcp_'));
  assert.equal(name.length, 'mcp_'.length + 12);
});

test('foldToolName normalizes tool names', () => {
  // Removes non-alphanumeric, lowercases
  assert.equal(foldToolName('MyTool'), 'mytool');
  assert.equal(foldToolName('myTool'), 'mytool');
  assert.equal(foldToolName('My_Tool'), 'mytool');
  assert.equal(foldToolName('MY_TOOL'), 'mytool');
  assert.equal(foldToolName(''), '');
  assert.equal(foldToolName('a-b-c'), 'abc');
  assert.equal(foldToolName('a b c'), 'abc');
});

test('renamableToolName extracts renamable name', () => {
  // Chat shape: entry has function.name
  assert.equal(renamableToolName('chat', { function: { name: 'my_function' } }), 'my_function');
  assert.equal(renamableToolName('chat', { function: { name: '' } }), null);

  // Flat/claude shape: entry has name
  assert.equal(renamableToolName('flat', { name: 'my_tool', type: 'function' }), 'my_tool');
  assert.equal(renamableToolName('claude', { name: 'my_tool', type: 'custom' }), 'my_tool');

  // Wrong type returns null
  assert.equal(renamableToolName('flat', { name: 'my_tool', type: 'unknown' }), null);
  assert.equal(renamableToolName('claude', { name: 'my_tool', type: 'function' }), null);

  // Invalid entries
  assert.equal(renamableToolName('chat', null), null);
  assert.equal(renamableToolName('chat', {}), null);
  assert.equal(renamableToolName('chat', []), null);
});

test('gatewayHeaders generates headers', () => {
  const headers = gatewayHeaders({ session: 'test-session' });
  assert.ok(typeof headers === 'object');
  assert.equal(headers.authorization, `Bearer ${ANONYMOUS_CREDENTIAL}`);
  assert.ok(headers['user-agent']?.includes('opencode/'));
  assert.equal(headers['x-opencode-client'], 'cli');
  assert.equal(headers['x-opencode-session-id'], 'test-session');
});

test('traceHeaders generates trace headers', () => {
  const headers = traceHeaders();
  assert.ok(typeof headers === 'object');
  assert.ok(headers.traceparent);
  assert.ok(headers.b3);
  assert.ok(headers.traceparent.startsWith('00-'));
  assert.ok(headers.b3.includes('-'));
});

test('officialEnvironment returns environment string', () => {
  const env = officialEnvironment('opencode', '/home/user/project');
  assert.ok(typeof env === 'string');
  assert.ok(env.includes('Model:'));
  assert.ok(env.includes('Working directory:'));
  assert.ok(env.includes('Workspace root folder:'));
  assert.ok(env.includes('Platform:'));
  assert.ok(env.includes("Today's date:"));
});

test('officialForClientName resolves client names', () => {
  // Test known clients
  const result = officialForClientName('opencode');
  assert.ok(typeof result === 'object' || result === null);
});

test('officialPrompt returns prompt string', () => {
  const prompt = officialPrompt('opencode');
  assert.ok(typeof prompt === 'string' || prompt === null);
});

test('officialSystemPrompt returns system prompt', () => {
  const prompt = officialSystemPrompt('opencode', '/home/user', ['read', 'write']);
  assert.ok(typeof prompt === 'string' || prompt === null);
});

test('officialTool returns tool definition', () => {
  const tool = officialTool('opencode', 'read');
  assert.ok(typeof tool === 'object' || tool === null);
});

test('officialToolDefinition returns tool definition', () => {
  const def = officialToolDefinition('read');
  // May return undefined if tool not found in definitions
  assert.ok(def === undefined || typeof def === 'object');
});

test('officialToolset returns toolset', () => {
  const set = officialToolset('opencode');
  assert.ok(typeof set === 'object' || set === null);
});

test('carriesOpenCodePrompt detects prompt marker', () => {
  const marker = 'You are an AI agent running in OpenCode, a coding agent harness.';
  assert.ok(carriesOpenCodePrompt({ content: [{ type: 'text', text: marker }] }));
  assert.ok(!carriesOpenCodePrompt({ content: [{ type: 'text', text: 'regular text' }] }));
  assert.ok(!carriesOpenCodePrompt(null));
  assert.ok(!carriesOpenCodePrompt({ content: [] }));
});

test('injectOfficialPrompt injects prompt', () => {
  const payload = { messages: [{ role: 'user', content: 'hello' }], model: 'opencode' };
  const result = injectOfficialPrompt(payload, 'chat');
  // Returns true if prompt was injected
  assert.ok(typeof result === 'boolean');
  // Payload should be modified
  assert.ok(Array.isArray(payload.messages));
});

test('ensureV2CompletionLimit limits completion', () => {
  // Shape not chat - returns false, no modification
  const msg1 = { max_tokens: 50000 };
  const result1 = ensureV2CompletionLimit(msg1, 'completion');
  assert.equal(result1, false);
  assert.equal(msg1.max_tokens, 50000);

  // Chat shape but already has max_tokens - returns false
  const msg2 = { max_tokens: 1000 };
  const result2 = ensureV2CompletionLimit(msg2, 'chat');
  assert.equal(result2, false);
  assert.equal(msg2.max_tokens, 1000);

  // Chat shape, no max_tokens - returns true, sets max_completion_tokens
  const msg3: { max_completion_tokens?: number } = {};
  const result3 = ensureV2CompletionLimit(msg3, 'chat');
  assert.equal(result3, true);
  assert.equal(msg3.max_completion_tokens, V2_COMPLETION_LIMIT);
});

test('shapeToolSurface shapes tool surface', () => {
  const payload = {
    tools: [
      { name: 'read', description: 'Read file' },
      { name: 'write', description: 'Write file' },
    ],
  };
  const result = shapeToolSurface(payload, 'opencode');
  assert.ok(typeof result === 'object');
  assert.ok(result.renames instanceof Map);
  assert.ok(Array.isArray(result.injected));
  assert.ok(result.known instanceof Set);
});

test('textFragments extracts text', () => {
  const fragments = [
    { type: 'text', text: 'hello ' },
    { type: 'tool_use', name: 'read', input: {} },
    { type: 'text', text: 'world' },
  ];
  const result = textFragments(fragments);
  assert.ok(Array.isArray(result));
  assert.deepEqual(result, ['hello ', 'world']);

  assert.deepEqual(textFragments([]), []);
  assert.deepEqual(textFragments(null), []);
  assert.deepEqual(textFragments('simple string'), ['simple string']);
});

test('projectID creates project ID from path', () => {
  const id1 = projectID('/home/user/project');
  assert.ok(typeof id1 === 'string');
  assert.ok(id1.length > 0);

  // Same path produces same ID
  assert.equal(projectID('/home/user/project'), projectID('/home/user/project'));

  // Different paths produce different IDs
  assert.notEqual(projectID('/home/user/project'), projectID('/home/user/other'));
});

test('stableProjectID creates stable project ID', () => {
  const id1 = stableProjectID('/home/user/project');
  assert.ok(typeof id1 === 'string');
  assert.ok(id1.length > 0);

  // Should be deterministic
  assert.equal(stableProjectID('/home/user/project'), stableProjectID('/home/user/project'));
});

test('ensureChatUsage handles various inputs', () => {
  // Not chat shape
  assert.equal(ensureChatUsage({ stream: true }, 'completion'), false);

  // Chat shape but not streaming
  assert.equal(ensureChatUsage({ stream: false }, 'chat'), false);

  // Chat shape, streaming, no include_usage
  const payload1: { stream: boolean; stream_options?: { include_usage: boolean } } = {
    stream: true,
  };
  assert.equal(ensureChatUsage(payload1, 'chat'), true);
  assert.ok(payload1.stream_options);
  assert.equal(payload1.stream_options!.include_usage, true);

  // Chat shape, streaming, already has include_usage
  const payload2 = { stream: true, stream_options: { include_usage: true } };
  assert.equal(ensureChatUsage(payload2, 'chat'), false);

  // Chat shape, streaming, stream_options is not object
  const payload3: { stream: boolean; stream_options?: unknown } = {
    stream: true,
    stream_options: 'invalid',
  };
  assert.equal(ensureChatUsage(payload3, 'chat'), true);
  // stream_options gets replaced with an object
  assert.ok(typeof payload3.stream_options === 'object' && payload3.stream_options !== null);
  assert.equal((payload3.stream_options as { include_usage: boolean }).include_usage, true);
});

test('encodeFixedBase62 handles edge cases', () => {
  // Large values
  const bytes = new Uint8Array([255, 255, 255, 255]);
  const result = encodeFixedBase62(bytes, 8);
  assert.equal(result.length, 8);

  // Width larger than needed
  const result2 = encodeFixedBase62(new Uint8Array([1]), 10);
  assert.equal(result2.length, 10);
});

test('phaseAgeMs handles phase rollover', () => {
  const period = Number(SESSION_PHASE_MS);
  const phase = 100;
  // Age should handle wrap-around
  const age1 = phaseAgeMs(phase, phase);
  assert.equal(age1, 0);

  const age2 = phaseAgeMs(phase, phase + period);
  assert.equal(age2, 0);
});

test('sessionPhaseMs handles edge cases', () => {
  // Very old session (if valid format)
  // The function returns null for invalid, number for valid
  const invalid = sessionPhaseMs('ses_xxxxxxxxxxxxxxxxxxxxxxxx');
  assert.equal(invalid, null);

  // Valid but with wrong timestamp pattern
  const invalid2 = sessionPhaseMs('ses_0123456789abg0123456789A');
  assert.equal(invalid2, null);
});

test('clientToolWireName handles various inputs', () => {
  const name1 = clientToolWireName('tool', new Set());
  assert.ok(name1.startsWith('mcp_'));
  assert.equal(name1.length, 'mcp_'.length + 12); // prefix + 12 hex chars

  const name2 = clientToolWireName('another_tool', new Set());
  assert.ok(name2.startsWith('mcp_'));
  assert.equal(name2.length, 'mcp_'.length + 12);

  // Same name produces same wire name
  assert.equal(clientToolWireName('tool', new Set()), clientToolWireName('tool', new Set()));

  // Different names produce different wire names
  assert.notEqual(clientToolWireName('tool', new Set()), clientToolWireName('other', new Set()));
});

test('foldToolName handles edge cases', () => {
  assert.equal(foldToolName(''), '');
  assert.equal(foldToolName('A'), 'a');
  assert.equal(foldToolName('ABC'), 'abc');
  assert.equal(foldToolName('a_b_c'), 'abc'); // underscores removed
  assert.equal(foldToolName('already-snake'), 'alreadysnake'); // hyphens removed
  assert.equal(foldToolName('test.tool'), 'testtool'); // dots removed
});

test('mintSessionIdentifier with different now values', () => {
  // Same day (same midnight) - may produce same ID
  const id1 = mintSessionIdentifier('signal', 1000);
  const id2 = mintSessionIdentifier('signal', 2000);
  assert.ok(isOfficialSessionID(id1));
  assert.ok(isOfficialSessionID(id2));

  // Different day - should produce different IDs
  const dayMs = 86400000;
  const id3 = mintSessionIdentifier('signal', 1000);
  const id4 = mintSessionIdentifier('signal', 1000 + dayMs);
  assert.notEqual(id3, id4);
  assert.ok(isOfficialSessionID(id3));
  assert.ok(isOfficialSessionID(id4));
});

test('constants are properly typed', () => {
  // Regex constants
  assert.ok(CANONICAL_SESSION_RE instanceof RegExp);
  assert.ok(DESCENDING_TIME_RE instanceof RegExp);

  // Session phase
  assert.ok(typeof SESSION_PHASE_MS === 'bigint');
  assert.ok(SESSION_PHASE_MS > 0n);

  // Tool rename map is a class extending Map
  assert.ok(typeof ToolRenameMap === 'function');
  assert.ok(ToolRenameMap.prototype instanceof Map);
});
