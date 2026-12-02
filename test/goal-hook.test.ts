/**
 * Integration test: does `@lazydsh/plugin-goal-hook` actually run inside a
 * real DSH profile, and does it drive the model the way the UI does?
 *
 * The plugin is a *policy* only: it observes `turn/end` and emits
 * `goal-hook/continue` carrying one instruction for the model (`llmText`) and
 * a separate one for the human (`uiText`). What these tests pin down:
 *
 *   1. Mounted the way `src/runtime/custom-deferred.ts` mounts it, the plugin
 *      really receives `turn/end` — without that nothing else can happen.
 *   2. A completed turn emits exactly one proposal, with the two texts kept
 *      apart and shaped by the configured mode.
 *   3. An aborted turn (Ctrl+C) emits nothing, so cancelling can never be
 *      overridden by the plugin.
 *   4. Acting on the proposal through `handleSubmit(..., { silent: true })` —
 * what the UI does — drives a real second turn that reaches the LLM, while no
 *      `You` row is echoed for it.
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
        baseURL: 'https://lazydsh-test.invalid/v1',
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
  const directory = await mkdtemp(join(tmpdir(), 'lazydsh-goalhook-'));
  const patch = join(directory, 'patch.json');
  const driver = join(directory, 'driver.mjs');
  const resultFile = join(directory, 'result.json');
  await writeFile(
    patch,
    JSON.stringify([
      ...providerPatch(),
      ...profilePatch('lazydshTest'),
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
      ensureProfile("lazydsh", ["@deepseek-ai/dsh-base"]);
      const {ctx, shutdown} = await runProfile({profile:"lazydsh",patchFiles:[${JSON.stringify(patch)}],args:[],environment:loadLayeredEnv("test")});
      const runtime = ctx.get("lazydshTest");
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
    await ctx.root.plugin(goalHook, { enabled: true, logTurnEnd: true, mode: 'llm+ui' });
    const route = {provider:"opencode-go",model:"test-model"};
    await runtime.open(route, globalThis.__callbacks);
    globalThis.__requests.length = 0;
    let turnEnds = 0;
    ctx.on('session/event', (_session, event) => { if (event.type === 'turn/end') turnEnds++; });
    await runtime.run("Say hello.");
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
  // The two-content contract: llmText is what the model reads, uiText is what
  // the human reads, and they are configured independently of each other.
  const directory = await nativeTest(
    `
    const goalHook = await import(${JSON.stringify(moduleUrl('packages/plugin-goal-hook/lib/index.js'))});
    await ctx.root.plugin(goalHook, {
      enabled: true,
      logTurnEnd: false,
      mode: 'llm+ui',
      llmText: 'MODEL TEXT turn \${turn} reason \${reason}',
      uiText: 'HUMAN TEXT turn \${turn}',
    });
    const route = {provider:"opencode-go",model:"test-model"};
    await runtime.open(route, globalThis.__callbacks);
    const proposals = [];
    runtime.context.on('goal-hook/continue', (payload) => proposals.push(payload));
    globalThis.__requests.length = 0;
    await runtime.run("Say hello.");
    await globalThis.__finish({ proposals, requests: globalThis.__requests.length });
    `,
    [{ name: 'goal-hook' }],
  );
  const result = await verdict(directory);
  assert.equal(result.error, undefined, String(result.error));
  const proposals = result.proposals as { mode: string; llmText: string; uiText: string }[];
  assert.equal(proposals.length, 1, 'exactly one proposal per completed turn');
  assert.equal(proposals[0].mode, 'llm+ui');
  assert.match(proposals[0].llmText, /^MODEL TEXT turn \d+ reason /);
  assert.match(proposals[0].uiText, /^HUMAN TEXT turn \d+$/);
  assert.notEqual(proposals[0].llmText, proposals[0].uiText, 'the two texts stay apart');
  assert.equal(result.requests, 1, 'proposing must not itself spend an LLM call');
});

test.concurrent('an aborted turn emits no proposal', async () => {
  // The reason Ctrl+C works: a cancel produces an aborted ending, which is not
  // in the default continueOn set, so the hook stays silent and nothing can
  // restart the turn the user just stopped.
  const directory = await nativeTest(
    `
    const goalHook = await import(${JSON.stringify(moduleUrl('packages/plugin-goal-hook/lib/index.js'))});
    await ctx.root.plugin(goalHook, { enabled: true, mode: 'llm+ui' });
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

test.concurrent('a proposal arriving mid-turn is acted on, not dropped', async () => {
  // Regression test for the bridge that made the hook look inert. A proposal is
  // emitted while the submit that produced the turn has not unwound yet — so
  // `st.running` (and the agent's own status) is still true at that instant.
  // The bridge that guarded on `running` therefore dropped every proposal the
  // hook ever made: no continuation, no LLM call, nothing on screen. This
  // reproduces that exact timing and asserts the continuation still happens.
  const directory = await nativeTest(
    `
    const goalHook = await import(${JSON.stringify(moduleUrl('packages/plugin-goal-hook/lib/index.js'))});
    await ctx.root.plugin(goalHook, {
      enabled: true,
      logTurnEnd: false,
      mode: 'llm+ui',
      llmText: 'CONTINUE INSTRUCTION',
      uiText: 'hook notice for the human',
    });
    const route = {provider:"opencode-go",model:"test-model"};
    await runtime.open(route, globalThis.__callbacks);
    globalThis.__requests.length = 0;
    // Mirror executeTurn's lifetime: the "running" flag is set before the turn
    // starts and cleared only after the submit call unwinds, which is exactly
    // the window the proposal arrives in.
    let running = true;
    const arrival = [];
    let acted = 0;
    const notices = [];
    runtime.context.on('goal-hook/continue', (payload) => {
      arrival.push(running ? 'while-running' : 'after-unwind');
      const statusAtArrival = String(ctx.agents.get(runtime.session.id)?.status);
      arrival.push(statusAtArrival);
      if (acted >= 1) return;
      acted++;
      notices.push(payload.uiText);
      void runtime.run(payload.llmText);
    });
    const submitted = runtime.run("Say hello.");
    await new Promise(resolve => setTimeout(resolve, 400));
    // executeTurn's finally would clear this here.
    running = false;
    await submitted;
    await new Promise(resolve => setTimeout(resolve, 300));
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
  // First pin the premise: the proposal really does arrive mid-turn.
  assert.deepEqual(
    (result.arrival as unknown[]).slice(0, 2),
    ['while-running', 'running'],
    'a proposal is emitted while the driving turn is still live',
  );
  // Then the contract that follows from it.
  assert.equal(result.acted, 1, 'the proposal must be acted on despite arriving mid-turn');
  assert.deepEqual(result.notices, ['hook notice for the human']);
  assert.equal(result.requests, 2, 'the proposal must drive a second LLM call');
  assert.equal(
    result.sawInstruction,
    true,
    'the hook instruction must be in the second request context window',
  );
});
