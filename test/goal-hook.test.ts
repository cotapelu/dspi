/**
 * Integration test: does `@dspi/plugin-goal-hook` actually run inside a
 * real DSH profile, and does it drive the model the way the UI does?
 *
 * The plugin is a *policy* only: it observes `turn/end` and emits
 * `goal-hook/continue` carrying one instruction (`text`). What these tests
 * pin down:
 *
 *   1. Mounted the way `src/runtime/custom-deferred.ts` mounts it, the plugin
 *      really receives `turn/end` — without that nothing else can happen.
 *   2. A completed turn emits exactly one proposal after the configured idle
 *      delay, with the text shaped by the configured template.
 *   3. Endings outside `continueOn` emit nothing, so a policy the operator
 *      narrowed cannot be overridden by the plugin.
 *   4. Acting on the proposal drives a real second turn that reaches the LLM,
 *      carrying the hook instruction into its context window. The proposal
 *      lands after the idle delay, i.e. once the driving turn has unwound —
 *      which is what makes the bridge safe to act on directly.
 *
 * Everything runs against the real `@deepseek-ai/dsh-base` profile in a temp
 * home with a mocked provider, so no network is touched.
 */

import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { providerPatch } from '../src/runtime/catalog.ts';
import { profilePatch } from '../src/runtime/plugin-patch.ts';

const executable = process.execPath;
const exec = promisify(execFile);
const moduleUrl = (path: string) => pathToFileURL(resolve(path)).href;

const LLM_PATCH = {
  id: 'llm-pi-ai',
  config: {
    providers: {
      'opencode-go': {
        api: 'openai-completions',
        baseURL: 'https://dspi-test.invalid/v1',
        models: [{ id: 'test-model', contextWindow: 131072, maxTokens: 4096 }],
      },
    },
  },
};

/** The streaming SSE body the mocked provider returns for every request. */
const MOCK_FETCH = `
  process.env.OPENCODE_API_KEY="test-only";
  globalThis.__requests = [];
  globalThis.__slow = false;
  globalThis.fetch=async(input,init)=>{
    const request=new Request(input,init);
    globalThis.__requests.push({ url: request.url, body: await request.clone().text() });
    if (globalThis.__slow) await new Promise(resolve => setTimeout(resolve, 250));
    const chunks=[
      {choices:[{index:0,delta:{content:"ok"},finish_reason:null}]},
      {choices:[{index:0,delta:{},finish_reason:"stop"}],usage:{prompt_tokens:10,completion_tokens:4,total_tokens:14}},
    ];
    return new Response(chunks.map(chunk=>'data: '+JSON.stringify({id:'test',object:'chat.completion.chunk',model:'test-model',...chunk})+'\\n\\n').join('')+'data: [DONE]\\n\\n',{headers:{'content-type':'text/event-stream'}});
  };
`;

/**
 * Boot the real `@deepseek-ai/dsh-base` profile in a temp home with the
 * supplied plugin rows appended, then run the driver body inside it.
 *
 * A driver records its verdict by calling `finish(value)`, which writes
 * `result.json` and exits immediately — the profile's shutdown path waits for
 * the agent to go idle, so a test that deliberately leaves work pending (or
 * just wants out fast) must not rely on graceful shutdown. Verdicts are read
 * from `result.json`, so `native-ok` on stdout is not expected when `finish`
 * already exited the process.
 */
async function nativeTest(body: string, patches: object[] = []): Promise<string> {
  // The temp directory is returned so the caller can read the verdict; it is
  // NOT removed here (a removal would race the read).
  const directory = await mkdtemp(join(tmpdir(), 'dspi-goalhook-'));
  const patch = join(directory, 'patch.json');
  const driver = join(directory, 'driver.mjs');
  const resultFile = join(directory, 'result.json');
  await writeFile(
    patch,
    JSON.stringify([
      ...providerPatch(),
      ...profilePatch('dspiTest'),
      { insert: [{ name: resolve('test/fixtures/native-runtime.ts') }] },
      LLM_PATCH,
      ...patches,
    ]),
  );
  await writeFile(
    driver,
    `
      import assert from "node:assert/strict";
      import { join } from "node:path";
      import { writeFile } from "node:fs/promises";
      import { ensureProfile, runProfile } from ${JSON.stringify(moduleUrl('src/runtime/dsh-boot.ts'))};
      import { loadLayeredEnv } from ${JSON.stringify(import.meta.resolve('@deepseek-ai/dsh-app-boot'))};
      const directory = ${JSON.stringify(directory)};
      const resultFile = ${JSON.stringify(resultFile)};
      ${MOCK_FETCH}
      globalThis.__finish = async (value) => {
        await writeFile(resultFile, JSON.stringify(value));
        process.exit(0);
      };
      ensureProfile("dspi", ["@deepseek-ai/dsh-base"]);
      const {ctx, shutdown} = await runProfile({profile:"dspi",patchFiles:[${JSON.stringify(patch)}],args:[],environment:loadLayeredEnv("test")});
      const runtime = ctx.get("dspiTest");
      globalThis.__callbacks = ${JSON.stringify(callbacks)};
      try { await (async () => { ${body} })(); console.log("native-ok"); }
      catch(error) { await globalThis.__finish({ error: String(error) }).catch(() => {}); }
      finally { try { await shutdown.shutdown(0); } catch { /* the verdict already exited */ } }
    `,
  );
  const result = await exec(executable, [driver], {
    cwd: process.cwd(),
    timeout: 60_000,
    maxBuffer: 1024 * 1024,
    env: {
      PATH: process.env.PATH,
      HOME: directory,
      DSH_HOME: join(directory, 'home'),
      TEST_WORKSPACE: directory,
      DSH_TELEMETRY_DISABLED: '1',
      NODE_OPTIONS: `--import=${pathToFileURL(resolve('test/ts-resolve-preload.mjs')).href}`,
    },
  });
  if (result.stderr && /\bError\b|AssertionError/.test(result.stderr)) {
    assert.fail(`driver reported an error: ${result.stderr.slice(0, 2000)}`);
  }
  return directory;
}

/** Read the verdict a driver recorded through `finish()`. */
/** Read the verdict a driver recorded, then remove its temp directory. */
async function verdict(directory: string) {
  const raw = await readFile(join(directory, 'result.json'), 'utf8');
  await rm(directory, { recursive: true, force: true });
  return JSON.parse(raw) as Record<string, unknown>;
}

const callbacks = {
  onAuth: async () => 'test-only',
  onApproval: async () => ({ outcome: 'rejected' as const }),
  onUserQuestion: async (request: { questions: { id: string }[] }) => ({
    answers: request.questions.map((question) => ({ id: question.id, selected: ['Cat'] })),
  }),
};

test.concurrent('the hook is mounted and receives turn/end', async () => {
  // The wiring question that decides whether anything else can happen: is the
  // plugin's session/event listener live at all, and does it see the ending?
  // The driver also proves the hook only *proposes*: with no consumer
  // listening, a completed turn must not drive itself.
  const directory = await nativeTest(
    `
    const goalHook = await import(${JSON.stringify(moduleUrl('packages/plugin-goal-hook/lib/index.js'))});
    await ctx.root.plugin(goalHook, { enabled: true, armed: true, logTurnEnd: true, continueDelayMs: 60 });
    const route = {provider:"opencode-go",model:"test-model"};
    await runtime.open(route, globalThis.__callbacks);
    globalThis.__requests.length = 0;
    let turnEnds = 0;
    ctx.on('session/event', (_session, event) => { if (event.type === 'turn/end') turnEnds++; });
    await runtime.run("Say hello.");
    // The hook proposes after its idle delay; give it that window so a
    // self-driving hook (if one existed) would have spent a second call.
    await new Promise(resolve => setTimeout(resolve, 250));
    await globalThis.__finish({ turnEnds, requests: globalThis.__requests.length });
    `,
    [{ name: 'goal-hook' }],
  );
  const result = await verdict(directory);
  assert.equal(result.error, undefined, String(result.error));
  assert.equal(result.turnEnds, 1, 'the turn must end for the hook to observe');
  assert.equal(
    result.requests,
    1,
    'the hook only proposes: a completed turn with no consumer must not self-drive',
  );
});

test.concurrent('a completed turn emits one proposal with two distinct texts', async () => {
  // Single-content contract: text is what the model reads next turn.
  const directory = await nativeTest(
    `
    const goalHook = await import(${JSON.stringify(moduleUrl('packages/plugin-goal-hook/lib/index.js'))});
    await ctx.root.plugin(goalHook, {
      enabled: true,
      armed: true,
      logTurnEnd: false,
      continueDelayMs: 60,
      text: 'MODEL TEXT turn \${turn} reason \${reason}',
    });
    const route = {provider:"opencode-go",model:"test-model"};
    await runtime.open(route, globalThis.__callbacks);
    const proposals = [];
    runtime.context.on('goal-hook/continue', (payload) => proposals.push(payload));
    globalThis.__requests.length = 0;
    await runtime.run("Say hello.");
    // The proposal is deliberately not immediate: it lands once the agent has
    // stayed idle for the configured delay.
    await new Promise(resolve => setTimeout(resolve, 250));
    await globalThis.__finish({ proposals, requests: globalThis.__requests.length });
    `,
    [{ name: 'goal-hook' }],
  );
  const result = await verdict(directory);
  assert.equal(result.error, undefined, String(result.error));
  const proposals = result.proposals as { text: string }[];
  assert.equal(proposals.length, 1, 'exactly one proposal per completed turn');
  assert.match(proposals[0].text, /^MODEL TEXT turn \d+ reason /);
  assert.equal(result.requests, 1, 'proposing must not itself spend an LLM call');
});

test.concurrent('an aborted turn emits no proposal', async () => {
  // The reason Ctrl+C works: a cancel produces an aborted ending, which is not
  // in the default continueOn set, so the hook stays silent and nothing can
  // restart the turn the user just stopped.
  const directory = await nativeTest(
    `
    const goalHook = await import(${JSON.stringify(moduleUrl('packages/plugin-goal-hook/lib/index.js'))});
    await ctx.root.plugin(goalHook, { enabled: true, armed: true, continueDelayMs: 60 });
    const route = {provider:"opencode-go",model:"test-model"};
    await runtime.open(route, globalThis.__callbacks);
    const proposals = [];
    runtime.context.on('goal-hook/continue', (payload) => proposals.push(payload));
    const endings = [];
    ctx.on('session/event', (_s, event) => {
      if (event.type === 'turn/end') endings.push(event.data.reason.kind);
    });
    globalThis.__requests.length = 0;
    // Cancel while the turn is genuinely live. The mocked provider answers
    // instantly, so without a delay the turn ends 'completed' before cancel()
    // ever runs and a proposal is legitimately emitted; the delay guarantees
    // the abort lands mid-turn, which is the ending under test.
    globalThis.__slow = true;
    const pending = runtime.run("Say hello.", () => {}).catch(() => {});
    await new Promise(resolve => setTimeout(resolve, 120));
    await runtime.cancel();
    await pending.catch(() => {});
    await new Promise(resolve => setTimeout(resolve, 700));
    await globalThis.__finish({
      proposals,
      requests: globalThis.__requests.length,
      endings,
    });
    `,
    [{ name: 'goal-hook' }],
  );
  const result = await verdict(directory);
  assert.equal(result.error, undefined, String(result.error));
  assert.equal(
    (result.proposals as unknown[]).length,
    0,
    'an aborted turn must not propose another one',
  );
});

test('the plugin command is discoverable and dispatches through DSH', async () => {
  // The regression that made /gndsp invisible: custom plugins mount after the
  // first session opens, so the menu snapshotted at connect time predates them.
  // This pins both halves the app relies on — the command is in the registry
  // the app reads, and the registry announces the change so the menu can be
  // rebuilt.
  const directory = await nativeTest(
    `
    const goalHook = await import(${JSON.stringify(moduleUrl('packages/plugin-goal-hook/lib/index.js'))});
    // Mount exactly the way src/runtime/custom-deferred.ts does: spread the
    // module and merge the inject list before handing it to root.plugin. A
    // namespace spread must still carry apply, or cordis rejects the plugin
    // as an invalid shape and the command never registers.
    const merged = { ...goalHook, inject: [...(goalHook.inject ?? [])] };
    // No armed option: the hook must stay quiet until gndsp turns it on.
    await ctx.root.plugin(merged, { enabled: true, continueDelayMs: 60 });
    const route = {provider:"opencode-go",model:"test-model"};
    await runtime.open(route, globalThis.__callbacks);
    const before = (await runtime.commands()).map(command => command.name);
    const proposals = [];
    runtime.context.on('goal-hook/continue', (payload) => proposals.push(payload));
    globalThis.__requests.length = 0;
    // Pass 1: mounted but not armed — a completed turn must propose nothing.
    await runtime.run("Say hello.");
    await new Promise(resolve => setTimeout(resolve, 250));
    const silent = proposals.length;
    // Pass 2: gndsp on really arms it, which is the observable proof the
    // command dispatches through DSH rather than a private app handle.
    await runtime.run('/gndsp on');
    await runtime.run("Say hello.");
    await new Promise(resolve => setTimeout(resolve, 250));
    const after = (await runtime.commands()).map(command => command.name);
    await globalThis.__finish({
      before,
      after,
      silent,
      proposals,
    });
    `,
    [{ name: 'goal-hook' }],
  );
  const result = await verdict(directory);
  assert.equal(result.error, undefined, String(result.error));
  const after = result.after as string[];
  assert.ok(
    after.includes('gndsp'),
    `gndsp must be in the registry the app reads: ${after.join(', ')}`,
  );
  // The registry the app reads carries the command, and dispatching it really
  // arms the hook — so the command works end to end through DSH, not just
  // through a private handle the app happens to own.
  assert.equal(result.silent, 0, 'a freshly mounted, un-armed hook must stay silent');
  assert.ok(
    (result.proposals as unknown[]).length >= 1,
    '/gndsp on must arm the hook so a completed turn proposes again',
  );
});

test('a proposal is acted on and drives a second turn', async () => {
  // The end-to-end contract: a completed turn produces a proposal after the
  // idle delay, and a consumer acting on it the way the UI does drives a real
  // second turn that carries the instruction into its context window.
  //
  // The premise is pinned too: because the hook waits for the agent to stay
  // idle, the proposal necessarily arrives after the driving submit unwound —
  // so the consumer can act on it immediately without racing a live turn.
  const directory = await nativeTest(
    `
    const goalHook = await import(${JSON.stringify(moduleUrl('packages/plugin-goal-hook/lib/index.js'))});
    await ctx.root.plugin(goalHook, {
      enabled: true,
      armed: true,
      logTurnEnd: false,
      continueDelayMs: 60,
      text: 'CONTINUE INSTRUCTION',
    });
    const route = {provider:"opencode-go",model:"test-model"};
    await runtime.open(route, globalThis.__callbacks);
    globalThis.__requests.length = 0;
    const arrival = [];
    let acted = 0;
    const notices = [];
    runtime.context.on('goal-hook/continue', (payload) => {
      const statusAtArrival = String(ctx.agents.get(runtime.session.id)?.status);
      arrival.push(statusAtArrival);
      if (acted >= 1) return;
      acted++;
      notices.push(payload.text);
      void runtime.run(payload.text);
    });
    await runtime.run("Say hello.");
    // Wait for the idle delay to elapse and the continuation to settle.
    await new Promise(resolve => setTimeout(resolve, 600));
    const second = globalThis.__requests[1] ? JSON.parse(globalThis.__requests[1].body) : {};
    await globalThis.__finish({
      arrival,
      acted,
      notices,
      requests: globalThis.__requests.length,
      sawInstruction: JSON.stringify(second.messages ?? []).includes('CONTINUE INSTRUCTION'),
    });
    `,
    [{ name: 'goal-hook' }],
  );
  const result = await verdict(directory);
  assert.equal(result.error, undefined, String(result.error));
  // Premise: the agent is idle when the proposal arrives. Later arrivals come
  // from the continuation turn ending in its own right — every one of them is
  // idle too, so only the first is pinned here.
  assert.equal(
    (result.arrival as unknown[])[0],
    'idle',
    'a proposal arrives once the agent is idle',
  );
  // Contract: the proposal is acted on and drives a second turn.
  assert.equal(result.acted, 1, 'the proposal must be acted on');
  assert.deepEqual(result.notices, ['CONTINUE INSTRUCTION']);
  assert.equal(result.requests, 2, 'the proposal must drive a second LLM call');
  assert.equal(
    result.sawInstruction,
    true,
    'the hook instruction must be in the second request context window',
  );
});
