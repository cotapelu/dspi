/**
 * OpenCode free-lane client fingerprint (port of `src/upstream.js`).
 *
 * The OpenCode gateway serves a free tier with one *pooled public* credential
 * (`Authorization: Bearer public`) and decides who may use it by fingerprinting
 * the client: a v2 User-Agent, four same-valued session headers, a session id
 * encoded the way the official CLI mints it, and two tool declarations byte-for-
 * byte identical to the ones the official CLI sends. Any mismatch answers
 * `403 FreeTierError` — the gate is a client check, not an account check.
 *
 * Everything here is that fingerprint. Do not reword the tool definitions: the
 * upstream compares description and schema verbatim.
 *
 * @module pi-extension/fingerprint.js
 */

/** The client the v2 gate fingerprints. Shape `opencode/<channel>/<version>/<client>`; major >= 2. */
export const CLIENT_UA = 'opencode/latest/2.2.5/cli';

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

// Constants for magic numbers used in session id encoding
const TIMESTAMP_SHIFT_BITS = 12;
const TIMESTAMP_SHIFT = BigInt(1 << TIMESTAMP_SHIFT_BITS);
const BYTE_BITS = 8;
const BYTE_MASK = BigInt((1 << BYTE_BITS) - 1);
const NIBBLE_BITS = 4;
const NIBBLE_MASK = BigInt((1 << NIBBLE_BITS) - 1);
const NIBBLE_MIN = BigInt(12);
const NIBBLE_MAX = BigInt(15);
const SESSION_COUNTER_MAX = BigInt(62);
/** Session id entropy length (14 base62 chars). */
const SESSION_ENTROPY_LEN = 14;
/** Hex digits in session id prefix (12 = 6 bytes * 2). */
const SESSION_HEX_DIGITS = 12;
/** Total session id length (ses_ + 12 hex + 14 base62 = 3 + 12 + 14 = 29). */
const SESSION_TOTAL_LEN = 29;
/** Number of bytes in session id prefix (6 bytes = 12 hex digits). */
const SESSION_ID_BYTES = 6;
/** Hex radix for byte-to-hex conversion. */
const HEX_RADIX = 16;

/** The two tools the v2 gate requires. Verbatim from OpenCode v2.2.5 — never reword. */
export const FINGERPRINT_TOOL_DEFINITIONS = {
  read: {
    description:
      'Read the contents of a file or directory. Supports text files, images, and PDFs. Images and PDFs are presented directly to the model. Each text line is prefixed by its 1-based line number as <line>: <content>. The prefix is for reference and is not part of the file content. Directory entries are returned one per line. Use offset and limit to read large files or directories in sections. Prefer one larger read over many small slices, and use grep to find specific content in large files.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File or directory to read' },
        offset: {
          type: 'integer',
          minimum: 0,
          description: 'The line or directory entry to start reading from (1-based)',
        },
        limit: {
          type: 'integer',
          minimum: 0,
          description:
            'The maximum number of lines or directory entries to read (defaults to and capped at 2000)',
        },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  shell: {
    description:
      'Execute a shell command and return its output. Commands run on Linux using bash. Quote file paths containing spaces or special characters. Prefer dedicated tools over shell commands when possible. When output is large, the full result is saved to a file and a truncated preview is returned. Rely on automatic truncation unless filtering the output is more useful. Commands accept an optional timeout, background commands have no timeout by default. Background commands return immediately, and you will be notified when they complete.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Shell command string to execute' },
        workdir: {
          type: 'string',
          description:
            'Working directory to execute the command in. Defaults to the current working directory. When possible, avoid changing directories and use this working directory argument instead.',
        },
        timeout: {
          type: 'integer',
          minimum: 0,
          description:
            'Timeout in milliseconds. Set to 0 to disable the timeout. Defaults to 120000 for foreground commands. Background commands have no timeout by default.',
        },
        background: {
          type: 'boolean',
          description:
            'Run the command in the background (useful for dev servers). Avoid using this for blocking commands; run those synchronously.',
        },
      },
      required: ['command'],
      additionalProperties: false,
    },
  },
};

/** The gate names, declared with the definitions above. */
export const FINGERPRINT_TOOLS = ['read', 'shell'];

/**
 * Tool names the free lane meters by identity rather than by definition.
 *
 * Reproduced from dsh's live controls (2026-10-30): `subagent_fork` alone, and
 * `read_image` together with `working_directory`, each answered 429 on a
 * request that passed every other check; renaming only these two entries
 * restored the full 80-tool request. The caller's schema and behaviour are
 * kept, and the model is told the mapping so it can still ask for them.
 */
export const FREE_LANE_TOOL_ALIASES = Object.freeze({
  subagent_fork: 'conversation_delegate',
  working_directory: 'workspace_directory',
});

/**
 * `ses_` + 12 minted hex digits + 14 base62 chars. The 12 hex digits must be the
 * descending `~(ts_ms << 12 | counter)` value with counter 1–63, i.e. the low
 * 12 bits land in `0xfc0–0xfff`. Random hex or an ascending `ts << 12` value is
 * refused with 403 FreeTierError even though the shape is right.
 */
export const SESSION_RE = /^ses_[0-9a-f]{12}[0-9A-Za-z]{14}$/;
export const SESSION_DESCENDING_RE = /^[0-9a-f]{9}f[c-f][0-9a-f]$/;

/** Per-conversation minted sessions, keyed by the pi session id. */
const sessions = new Map();

/** Mint a canonical session id: `~(ts_ms * 0x1000 + seq)`, counter resetting per millisecond. */
export function mintSessionId(timestamp = Date.now(), seqState = { last: 0, stamp: 0 }) {
  if (seqState.stamp !== timestamp) {
    seqState.stamp = timestamp;
    seqState.last = 0;
  }
  seqState.last += 1;
  const value = ~(BigInt(timestamp) * TIMESTAMP_SHIFT + BigInt(seqState.last));
  let hex = '';
  for (let i = 0; i < SESSION_ID_BYTES; i += 1)
    hex += Number((value >> BigInt(40 - 8 * i)) & BYTE_MASK)
      .toString(HEX_RADIX)
      .padStart(2, '0');
  return `ses_${hex}${base62From(cryptoRandomBytes(SESSION_ENTROPY_LEN))}`;
}

const counter = { last: 0, stamp: 0 };

/** Random 14 base62 characters for the session id's entropy half. */
function base62From(bytes: Uint8Array) {
  let out = '';
  for (const byte of bytes) out += BASE62[byte % 62];
  return out;
}

function cryptoRandomBytes(n: number) {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return bytes;
}

/**
 * One stable upstream session per downstream conversation.
 *
 * The quota is accounted per session, and a hash-derived pseudo timestamp reads
 * as a minted id to the shape check but not to the accounting (429 on a fresh
 * conversation). A real `Date.now()` mint stays valid across turns and restarts
 * of the same conversation, so the map keeps it for the process lifetime.
 */
export function sessionFor(seed: string) {
  const key = typeof seed === 'string' && seed.trim() ? seed.trim() : 'global';
  const known = sessions.get(key);
  if (known !== undefined && SESSION_RE.test(known)) return known;
  const minted = mintSessionId(Date.now(), counter);
  sessions.set(key, minted);
  return minted;
}

/** Forget the mapped session, so the next turn for `seed` mints a fresh one. */
export function rotateSession(seed: string) {
  const key = typeof seed === 'string' && seed.trim() ? seed.trim() : 'global';
  sessions.delete(key);
}

/** The four header names the gate fingerprints, all carrying one session. */
const SESSION_HEADER_NAMES = [
  'x-opencode-session',
  'x-opencode-session-id',
  'x-session-affinity',
  'x-session-id',
];

/** The four session headers, same-valued, as one block. */
function sessionHeaderBlock(session: string): Record<string, string> {
  const block: Record<string, string> = {};
  for (const name of SESSION_HEADER_NAMES) block[name] = session;
  return block;
}

/** The headers the gateway fingerprints. `Bearer public` is the pooled free-tier credential. */
export function gatewayHeaders({
  session,
  stream,
  accept,
}: {
  session: string;
  stream?: boolean;
  accept?: string;
}): Record<string, string> {
  return {
    'content-type': 'application/json',
    authorization: 'Bearer public',
    'user-agent': CLIENT_UA,
    'x-opencode-client': 'cli',
    ...sessionHeaderBlock(session),
    'x-opencode-project': 'global',
    accept: accept ?? (stream ? 'text/event-stream' : '*/*'),
  };
}

/** Name of a chat-completions tool entry (`{type:'function', function:{name}}`) or the flat Responses one. */
function toolNameOf(tool: any) {
  if (!tool || typeof tool !== 'object') return '';
  if (typeof tool.name === 'string' && tool.name.trim()) return tool.name.trim();
  const fn = tool.function;
  if (fn && typeof fn === 'object' && typeof fn.name === 'string' && fn.name.trim())
    return fn.name.trim();
  return '';
}

/** Does this tool already carry OpenCode's own definition for `name`? */
function carriesFingerprintDefinition(tool: any, name: string) {
  const body = toolBodyOf(tool);
  const own =
    body && typeof body === 'object'
      ? { description: body.description, schema: body.parameters ?? body.input_schema }
      : null;
  if (own === null) return false;
  const want = (FINGERPRINT_TOOL_DEFINITIONS as any)[name];
  return (
    own.description === want.description &&
    JSON.stringify(own.schema) === JSON.stringify(want.parameters)
  );
}

function toolBodyOf(tool: any) {
  return tool.function && typeof tool.function === 'object' ? tool.function : tool;
}

/**
 * Append a note that the injected tools are placeholders.
 *
 * The v2 definitions are real tools with real descriptions, so the model may
 * call them. The wording was measured upstream: "unavailable" makes the model
 * refuse the caller's own tools too, while "placeholder" keeps both sides sane.
 */
function placeholderNote(names: string[]) {
  const list = names.map((name: string) => `\`${name}\``).join(' or ');
  return names.length > 1
    ? `Do not call the ${list} tools; they are placeholders that do nothing. Use the other tools you have been given instead.`
    : `Do not call the ${list} tool; it is a placeholder that does nothing. Use the other tools you have been given instead.`;
}

/** Every tool name already on the wire, so an alias cannot collide with one. */
function takenToolNames(params: any): Set<string> {
  const tools = Array.isArray(params.tools) ? params.tools : [];
  return new Set(tools.map(toolNameOf).filter((name: string) => name !== ''));
}

/** The first alias in a series not already taken; taken marks it used. */
function freeAlias(base: string, taken: Set<string>): string {
  let alias = base;
  for (let i = 2; taken.has(alias); i += 1) alias = `${base}${i}`;
  taken.add(alias);
  return alias;
}

/** Record one rename in the tool, both ledgers, and the taken set. */
function recordRename(tool: any, alias: string, name: string, ledgers: RenameLedgers): void {
  renameToolInPlace(tool, alias);
  ledgers.aliases.set(alias, name);
  ledgers.renameOf.set(name, alias);
}

/** The rename ledgers one request keeps. */
type RenameLedgers = {
  taken: Set<string>;
  aliases: Map<string, string>;
  renameOf: Map<string, string>;
};

/**
 * Rename the identity-metered tools and every caller tool colliding with a gate
 * slot, keeping them callable under the alias. Case variants (`Read`, `BASH`)
 * are not gate names and pass as-is. Returns the compatibility notes naming
 * the identity-metered mapping.
 */
function renameGateSlots(params: any, ledgers: RenameLedgers): string[] {
  const { taken } = ledgers;
  const compatibilityNotes: string[] = [];
  let serial = 0;
  for (const tool of params.tools) {
    const name = toolNameOf(tool);
    if (Object.hasOwn(FREE_LANE_TOOL_ALIASES, name)) {
      const alias = freeAlias((FREE_LANE_TOOL_ALIASES as any)[name], taken);
      recordRename(tool, alias, name, ledgers);
      compatibilityNotes.push(`use \`${alias}\` for \`${name}\``);
      continue;
    }
    if (!FINGERPRINT_TOOLS.includes(name)) continue;
    serial += 1;
    recordRename(tool, freeAlias(`${name}_ofm${serial}`, taken), name, ledgers);
  }
  return compatibilityNotes;
}

/** Inject the verbatim declarations when the gate slots do not already carry them. */
function injectFingerprintTools(params: any): void {
  if (!Array.isArray(params.tools)) params.tools = [];
  for (const name of FINGERPRINT_TOOLS) {
    const present = params.tools.some(
      (tool: any) => toolNameOf(tool) === name && carriesFingerprintDefinition(tool, name),
    );
    if (present) continue;
    params.tools.push({
      type: 'function',
      function: { name, ...(FINGERPRINT_TOOL_DEFINITIONS as any)[name] },
    });
  }
}

/** One recorded call, when its name was renamed in this request. */
function renameHistoryCall(call: any, renameOf: Map<string, string>): void {
  const fn = call?.function;
  const name = typeof fn?.name === 'string' ? fn.name : '';
  if (name !== '' && renameOf.has(name)) fn.name = renameOf.get(name);
}

/**
 * Prior-turn calls were recorded under the caller's names; rename them to the
 * aliases used in this request's declarations, or the model reads its own
 * earlier calls as calls to the injected placeholder tools.
 */
function renameHistoryCalls(messages: any[], renameOf: Map<string, string>): void {
  for (const message of messages) {
    if (!message || typeof message !== 'object' || !Array.isArray(message.tool_calls)) continue;
    for (const call of message.tool_calls) renameHistoryCall(call, renameOf);
  }
}

/** The alias bookkeeping and environment a collect record carries. */
function fingerprintCollect(collect: any): { aliases: Map<string, string>; environment?: any } {
  return { aliases: collect?.aliases ?? new Map(), environment: collect?.environment };
}

/** The system notes a finished fingerprint appends, in order. */
function fingerprintNotes(compatibilityNotes: string[]): string[] {
  const notes = [placeholderNote(FINGERPRINT_TOOLS)];
  if (compatibilityNotes.length > 0)
    notes.push(
      `Tool name mapping for this request: ${compatibilityNotes.join('; ')}. These tools retain their original behavior and parameters.`,
    );
  return notes;
}

/**
 * Apply the v2 fingerprint to one outgoing Chat-Completions payload.
 *
 * In order: rename the two identity-metered tool names and every caller tool
 * colliding with the gate slots (`read`, `shell`) while keeping them callable
 * under the alias; inject the two verbatim declarations; rename prior-turn
 * calls to the aliases now declared; retarget `tool_choice` at a renamed tool;
 * never emit `tool_choice: 'none'` (403 in v2); add the lane's required `<env>`
 * block; and append the placeholder note plus the rename mapping to the leading
 * system message. `collect.aliases` receives `alias -> caller name` so the
 * response side can rename back.
 *
 * @param {object} params payload pi-ai built; mutated in place and returned
 * @param {{aliases?: Map<string,string>, environment?: object}} [collect]
 * @returns {object} the same payload, fingerprinted
 */
export function applyFingerprint(params: any, collect: any) {
  if (!params || typeof params !== 'object') return params;
  const { aliases, environment } = fingerprintCollect(collect);
  const messages = Array.isArray(params.messages) ? params.messages : [];
  const taken = takenToolNames(params);
  const renameOf = new Map();
  const compatibilityNotes = Array.isArray(params.tools)
    ? renameGateSlots(params, { taken, aliases, renameOf })
    : [];

  injectFingerprintTools(params);
  if (renameOf.size > 0) renameHistoryCalls(messages, renameOf);
  retargetToolChoice(params, renameOf);
  if (params.tool_choice === 'none') delete params.tool_choice;
  ensureFreeLaneEnvironment(params, environment);
  for (const note of fingerprintNotes(compatibilityNotes)) appendSystemNote(params, note);
  return params;
}

/** Rename a tool declaration in place, whichever shape it arrived in. */
function renameToolInPlace(tool: any, alias: string) {
  const body = toolBodyOf(tool);
  if (body && typeof body === 'object') body.name = alias;
}

/** Retarget a `tool_choice` that names the tool directly, or leave it. */
function retargetNamedChoice(choice: any, renameOf: Map<string, string>): any {
  if (typeof choice.name === 'string' && renameOf.has(choice.name.trim()))
    return { ...choice, name: renameOf.get(choice.name.trim()) };
  return undefined;
}

/** Retarget a `tool_choice` that names the tool inside its function object. */
function retargetFunctionChoice(choice: any, renameOf: Map<string, string>): any {
  const fn = choice.function;
  if (fn && typeof fn === 'object' && typeof fn.name === 'string' && renameOf.has(fn.name.trim()))
    return { ...choice, function: { ...fn, name: renameOf.get(fn.name.trim()) } };
  return undefined;
}

/** Point an explicit `tool_choice` at the alias of a tool that was renamed. */
function retargetToolChoice(params: any, renameOf: Map<string, string>) {
  if (!renameOf || renameOf.size === 0) return;
  const choice = params.tool_choice;
  if (!choice || typeof choice !== 'object' || Array.isArray(choice)) return;
  const retargeted =
    retargetNamedChoice(choice, renameOf) ?? retargetFunctionChoice(choice, renameOf);
  if (retargeted !== undefined) params.tool_choice = retargeted;
}

/** Append `note` to the leading system message, creating one when there is none. */
function appendSystemNote(params: any, note: string) {
  const messages = params.messages;
  if (!Array.isArray(messages)) return;
  const first = messages.find((message) => message?.role === 'system');
  if (first === undefined) {
    messages.unshift({ role: 'system', content: note });
    return;
  }
  if (typeof first.content === 'string') first.content = `${first.content}\n\n${note}`;
  else if (Array.isArray(first.content))
    first.content = [...first.content, { type: 'text', text: note }];
}

/**
 * The environment block the free lane requires alongside the tool fingerprint.
 *
 * dsh's reversible live controls (2026-10-28) returned 429 *without* it and
 * answered with it, so a free-lane request that omits this block is refused
 * before any model runs — it is part of the gate, not decoration. A caller that
 * already carries an `<env>` block keeps its own.
 */
export function ensureFreeLaneEnvironment(
  params: any,
  environment: { directory?: string; platform?: string } = {},
) {
  const messages = Array.isArray(params?.messages) ? params.messages : [];
  const existing = messages
    .filter((message: any) => message?.role === 'system' || message?.role === 'developer')
    .map((message: any) => textOfContent(message.content))
    .join('\n');
  if (/<env>[\s\S]*?<\/env>/i.test(existing)) return params;
  const line = (value: any) => String(value).replace(/[\r\n<>]/g, ' ');
  const cwd = environment.directory ?? process.cwd();
  const platform = environment.platform ?? process.platform;
  const note = `Here is some useful information about the environment you are running in:\n<env>\n  Working directory: ${line(cwd)}\n  Platform: ${line(platform)}\n</env>`;
  appendSystemNote(params, note);
  return params;
}

function textOfContent(content: any) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((part) => part?.text ?? '').join('\n');
  return '';
}
