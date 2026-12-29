/**
 * Chain decision logic — capability intersection and the per-request link
 * decision (fallback / round-robin / smart / usage / pace), split out of
 * ./chains.ts. The parsing half owns chain shape; this half owns picks.
 */

/** pi's thinking levels, in the order the picker lists them. */
const PI_LEVELS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
const UNBOUNDED = Number.MAX_SAFE_INTEGER;

/**
 * The honest capacities of a chain: the intersection, never the union.
 *
 * A chain that advertised vision because its head supports it would hand a
 * text-only fallback an image it cannot read; a chain that advertised the head's
 * 1M window would overrun a 128K fallback. Only what every link can honour is
 * advertised, and a level any link refuses is not offered.
 */
export function intersectCapabilities(models: any[]) {
  const members = models.filter(Boolean);
  if (members.length === 0) return {};
  const input = ['text', 'image'].filter((kind) =>
    members.every((model: any) => (model.input ?? []).includes(kind))
  );
  const levels = PI_LEVELS.filter((level) =>
    members.every((model: any) => supportsLevel(model, level))
  );
  return {
    contextWindow: Math.min(...members.map((model: any) => model.contextWindow || UNBOUNDED)),
    maxTokens: Math.min(...members.map((model: any) => model.maxTokens || UNBOUNDED)),
    input,
    thinkingLevels: levels.length > 0 ? levels : ['off'],
  };
}

function supportsLevel(model: any, level: string) {
  const map = model.thinkingLevelMap;
  if (map === undefined) return level === 'off';
  const mapped = map[level];
  return mapped !== null && mapped !== undefined;
}

/**
 * The chain decision for one request, as `{ index, state }`.
 *
 * State carries `index` (current pick), `lastPick` (address most recently
 * dispatched), `walks` (failures since the last success, capped at
 * `links - 1`), and the round-robin cursor fields.
 */

/** The member's usable quota windows: fresh, ok, and within its lifetime. */
function quotaWindows(quota: any, now: number): any[] {
  const checked = Date.parse(quota?.checkedAt ?? '');
  if (
    !quota ||
    !['ok', 'available'].includes(quota.status) ||
    !Number.isFinite(checked) ||
    now - checked > 15 * 60_000 ||
    checked > now + 60_000
  )
    return [];
  return (quota.windows ?? []).filter(
    (w: any) =>
      typeof w?.remainingPercent === 'number' &&
      w.remainingPercent >= 0 &&
      w.remainingPercent <= 100
  );
}

/** The earliest reset among the member's still-open windows. */
function earliestReset(windows: any[]): number {
  return Math.min(
    ...windows
      .filter((w: any) => w.remainingPercent > 0)
      .map((w: any) => Date.parse(w.resetsAt ?? ''))
      .filter(Number.isFinite)
  );
}

/** The weekly window's runway: percent left per hour until it resets. */
function weeklyPace(windows: any[], now: number): number | null {
  const weekly = windows.find((w: any) => w.kind === 'weekly' || w.windowSeconds === 604800);
  if (weekly === undefined) return null;
  const hours = (Date.parse(weekly.resetsAt ?? '') - now) / 3600000;
  return Number.isFinite(hours) && hours > 0
    ? weekly.remainingPercent / Math.max(hours, 1 / 60)
    : null;
}

/** One member's routing readings for the smart-family strategies. */
type MemberScore = {
  row: any;
  index: number;
  exhausted: boolean;
  known: boolean;
  reset: number;
  pace: number | null;
  usage: number | null;
};

/** What a member score reads from the request, gathered once per decision. */
type MemberReadings = {
  quotaMap: Record<string, any>;
  usageMap: Record<string, any>;
  now: number;
  address: (model: any) => string;
};

function scoreMember(row: any, index: number, read: MemberReadings): MemberScore {
  const windows = quotaWindows(read.quotaMap[read.address(row)], read.now);
  const use = read.usageMap[read.address(row)];
  return {
    row,
    index,
    exhausted: windows.some((w: any) => w.remainingPercent <= 0),
    known: windows.length > 0,
    reset: earliestReset(windows),
    pace: weeklyPace(windows, read.now),
    usage: typeof use === 'number' && Number.isFinite(use) && use >= 0 ? use : null,
  };
}

/**
 * Compare two members on one optional metric: a known value beats an unknown
 * one, then the values themselves — ascending, or descending for pace (a
 * longer runway per unit of quota is better, so higher sorts first).
 * Returns `undefined` when the metric cannot separate them.
 */
function compareMetric(
  left: number | null,
  right: number | null,
  descending: boolean
): number | undefined {
  if (left === null || right === null)
    return left === null && right === null ? undefined : left !== null ? -1 : 1;
  if (left === right) return undefined;
  return descending ? right - left : left - right;
}

/** The strategy's preference order between two scored members. */
function compareMembers(left: any, right: any, strategy: string): number {
  const metric = (member: any) =>
    strategy === 'usage' ? member.usage : strategy === 'pace' ? member.pace : null;
  const compared = compareMetric(metric(left), metric(right), strategy === 'pace');
  if (compared !== undefined) return compared;
  if (strategy !== 'usage' && strategy !== 'pace') {
    if (left.known !== right.known) return left.known ? -1 : 1;
    if (left.reset !== right.reset) return left.reset - right.reset;
  }
  return left.index - right.index;
}

/** Pick the best member index for smart/usage/pace strategies. */
function pickBestLink(chain: any, members: any[], request: any): number {
  const now = Date.now();
  const quotaMap = (request?.quota ?? {}) as Record<string, any>;
  const usageMap = (request?.usage ?? {}) as Record<string, any>;
  const address = (m: any) => `${m?.provider}/${m?.id}`;
  const scored = members.map((row, index) =>
    scoreMember(row, index, { quotaMap, usageMap, now, address })
  );
  const sorted = scored
    .filter((v) => !v.exhausted)
    .sort((left: any, right: any) => compareMembers(left, right, chain.strategy));
  return sorted[0]?.index ?? 0;
}

/**
 * The address the last successful answer came from.
 *
 * `previous` is pi's own view of the latest successful answer, but it is not
 * populated on every path (measured: undefined for print-mode turns). The
 * transcript always carries it, so fall back to the last non-error assistant
 * message and use whichever is available.
 */
function resolvePreviousAddress(request: any, address: (model: any) => string): string | undefined {
  if (request.previous?.model) return address(request.previous.model);
  return lastAnswerIn(request.messages);
}

/**
 * The dead address to walk away from, or `undefined` when nothing is dead.
 *
 * When pi does populate `request.failed` (its overflow-recovery retry) it is
 * authoritative: a context overflow must not move the chain at all. Otherwise
 * the chain's own last pick is dead unless it is the model that answered last,
 * and the walk is capped at `links - 1` per streak.
 */
/** The chain's own last pick is dead unless it is the model that answered last. */
function lastPickIsDead(state: any, previousAddress: string | undefined): boolean {
  return (
    typeof state.lastPick === 'string' &&
    state.lastPick !== '' &&
    state.lastPick !== previousAddress
  );
}

function resolveDeadAddress(
  request: any,
  state: any,
  previousAddress: string | undefined,
  total: number,
  address: (model: any) => string
): string | undefined {
  const failedAddress = request.failed?.model ? address(request.failed.model) : undefined;
  if (failedAddress !== undefined)
    return isAdvanceable(request.failed?.message) ? failedAddress : undefined;
  const walkLeft = (state.walks ?? 0) < Math.max(1, total - 1);
  return lastPickIsDead(state, previousAddress) && walkLeft ? state.lastPick : undefined;
}

/** The chain's own last pick answered, so the failure streak is over. */
function resetWalksIfAnswered(state: any, previousAddress: string | undefined): any {
  if (
    typeof state.lastPick === 'string' &&
    state.lastPick !== '' &&
    previousAddress === state.lastPick
  )
    return { ...state, walks: 0 };
  return state;
}

/** Advance one link past `dead`, counting the failure. */
function advanceFromState(ctx: any, state: any, dead: string): any {
  const position = ctx.positionOf(dead);
  const next = wrap((position >= 0 ? position : ctx.currentIndex(state)) + 1, ctx.total);
  return { ...state, index: next, walks: (state.walks ?? 0) + 1 };
}

/** A continuation stays on the link that answered, when it is still a member. */
function continuationState(ctx: any, state: any): any {
  const position = ctx.positionOf(ctx.previousAddress);
  return position >= 0 ? { ...state, index: position } : state;
}

/** The round-robin rotation: cursor, sticky window, and the turn counter. */
function roundRobinState(ctx: any, state: any): any {
  const cursor = Number.isFinite(state.cursor) ? state.cursor : 0;
  const windowTurn = (Number.isFinite(state.windowTurn) ? state.windowTurn : 0) + 1;
  const full = windowTurn >= ctx.chain.stickyLimit;
  return {
    ...state,
    index: wrap(cursor, ctx.total),
    windowTurn: full ? 0 : windowTurn,
    cursor: full ? cursor + 1 : cursor,
    turn: (Number.isFinite(state.turn) ? state.turn : 0) + 1,
  };
}

/** The user-turn decision by strategy and failure state. */
function userState(ctx: any, state: any, dead: string | undefined): any {
  if (dead !== undefined) return { ...advanceFromState(ctx, state, dead), turn: 0 };
  if (['smart', 'usage', 'pace'].includes(ctx.chain.strategy))
    return { ...state, index: ctx.bestLink(), turn: 0 };
  if (ctx.chain.strategy === 'round-robin') return roundRobinState(ctx, state);
  return { ...state, index: 0, turn: 0 };
}

/** Fold the reason into the next router state (unchanged when nothing fires). */
function decideState(ctx: any): any {
  const state = resetWalksIfAnswered(ctx.state, ctx.previousAddress);
  const dead = resolveDeadAddress(ctx.request, state, ctx.previousAddress, ctx.total, ctx.address);
  const reason = ctx.request.reason;
  if (reason === 'continuation' && ctx.previousAddress !== undefined)
    return continuationState(ctx, state);
  if (reason === 'retry' && dead !== undefined) return advanceFromState(ctx, state, dead);
  if (reason === 'user') return userState(ctx, state, dead);
  return state;
}

/** Everything the decision steps read, gathered once. */
function chainContext(chain: any, members: any[], request: any): any {
  const total = members.length;
  const address = (model: any) => `${model?.provider}/${model?.id}`;
  return {
    chain,
    members,
    request,
    total,
    address,
    previousAddress: resolvePreviousAddress(request, address),
    positionOf: (wanted: string) => members.findIndex((model: any) => address(model) === wanted),
    currentIndex: (s: any) => wrap(Number.isFinite(s.index) ? s.index : 0, total),
    bestLink: () => pickBestLink(chain, members, request),
  };
}

export function decideLink({ chain, members, request }: any) {
  const bare = { index: 0, cursor: 0, windowTurn: 0, turn: 0, walks: 0 };
  const state = { ...bare, ...request.state };
  const ctx = chainContext(chain, members, request);
  ctx.state = state;
  const next = decideState(ctx);
  const index = ctx.currentIndex(next);
  return { index, state: { ...next, lastPick: ctx.address(members[index]) } };
}

/** Wrap an index into the chain. */
function wrap(index: number, total: number) {
  return ((index % total) + total) % total;
}

/** The last assistant answer that is not an error, as `provider/model`, if any. */
function lastAnswerIn(messages: any[]) {
  const list = Array.isArray(messages) ? messages : [];
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const message = list[index];
    if (message?.role !== 'assistant') continue;
    if (message.stopReason === 'error' || message.stopReason === 'aborted') continue;
    if (typeof message.provider !== 'string' || typeof message.model !== 'string') continue;
    return `${message.provider}/${message.model}`;
  }
  return undefined;
}

/**
 * Whether a failure should send the next request to a different link.
 *
 * Context overflow is compaction's job, not the chain's — swapping models for it
 * would only lose the cache the compaction is about to rebuild. An abort is the
 * user's own decision. Everything else (quota, region, 5xx, transport) is what a
 * chain exists for.
 */
export function isAdvanceable(message: any) {
  if (!message || typeof message !== 'object') return false;
  if (message.stopReason === 'aborted') return false;
  const text = String(message.errorMessage ?? '');
  if (/context.{0,12}(length|window).{0,24}(exceed|overflow)|context.?length.?exceeded/i.test(text))
    return false;
  return true;
}
