/**
 * Login-flow tests: the back affordance, the API-key step's behaviour, and the
 * ambient-credential notice.
 *
 * The DSH authorization seam is stood in for by a fake `Runtime` that answers
 * `authenticate` the way the real one does — a secret prompt through `onAuth`,
 * an `AuthorizationDeclinedError` when the human declines it — and the host's
 * `onAuth` renders a real `LoginDialog`, exactly as `ui-callbacks.ts` does. The
 * flow is therefore exercised through the same call the live seam makes,
 * without booting a profile.
 */
import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import { stripVTControlCharacters } from 'node:util';
import { AuthorizationDeclinedError } from '../src/runtime/contract.ts';
import {
  signIn,
  buildLoginProviderOptions,
  authenticateProvider,
  type AuthHost,
} from '../src/interactive-mode/auth-flow.ts';
import { LoginDialog, type LoginPrompt } from '../src/interactive-mode/components/login-dialog.ts';
import { OAuthSelectorComponent } from '../src/interactive-mode/components/oauth-selector.ts';
import type { Runtime } from '../src/runtime/runtime.ts';
import type { Callbacks } from '../src/runtime/contract.ts';

/** The prompt the fake seam asked, as the surface received it. */
interface AskedPrompt {
  kind: string;
  message: string;
  providerLabel?: string;
  placeholder?: string;
}

interface FakeSeam {
  runtime: Runtime;
  asked: AskedPrompt[];
}

/**
 * A `Runtime` that offers one API-key-only provider and runs its login the way
 * `runtime.authenticate` does: prompt for the secret through the surface, then
 * decline the attempt when the answer is empty.
 */
function fakeRuntime(
  providerId = 'acme',
  credentialKind = 'none',
  ambient: string[] = [],
): FakeSeam {
  const asked: AskedPrompt[] = [];
  const runtime = {
    authProviders: () => [{ value: providerId, label: 'Acme', description: 'acme · API key' }],
    getAuthorizationFlows: () => [],
    credentialSource: async () => ({ kind: credentialKind, label: 'Provider credentials' }),
    ambientSources: async () => ambient,
    hasCredentials: async () => credentialKind !== 'none',
    authenticate: async (
      _signal: AbortSignal | undefined,
      options?: { provider?: string; onAuth?: Callbacks['onAuth'] },
    ) => {
      const answer = await options?.onAuth?.('dspi/auth-prompt', {
        kind: 'secret',
        message: 'Acme API key',
        providerLabel: 'Acme',
        placeholder: 'Paste your Acme key…',
      });
      asked.push({
        kind: 'secret',
        message: 'Acme API key',
        providerLabel: 'Acme',
        placeholder: 'Paste your Acme key…',
      });
      // The seam declines an attempt whose prompt went unanswered, which is how
      // a cancelled step reaches the caller.
      if (typeof answer !== 'string' || !answer.trim()) throw new AuthorizationDeclinedError();
      return undefined;
    },
  } as unknown as Runtime;
  return { runtime, asked };
}

/** A host that records the panels `/login` shows instead of rendering them. */
function fakeHost(runtime: Runtime): {
  host: AuthHost;
  panels: { panel: unknown; dismissed: boolean }[];
  rows: string[];
  asks: AskedPrompt[];
} {
  const panels: { panel: unknown; dismissed: boolean }[] = [];
  const rows: string[] = [];
  const asks: AskedPrompt[] = [];
  const dismissTop = () => {
    const top = panels.at(-1);
    if (top) top.dismissed = true;
  };
  // The surface half of the seam: same shapes `ui-callbacks.ts` builds.
  const onAuth: NonNullable<Callbacks['onAuth']> = async (_method, params, signal) => {
    if (signal?.aborted) return null;
    const message = typeof params.message === 'string' ? params.message : 'Login';
    if (params.kind !== 'secret' && params.kind !== 'select') return null;
    const providerLabel =
      typeof params.providerLabel === 'string' ? params.providerLabel : undefined;
    asks.push({
      kind: params.kind,
      message,
      ...(providerLabel === undefined ? {} : { providerLabel }),
      ...(typeof params.placeholder === 'string' ? { placeholder: params.placeholder } : {}),
    });
    const prompt: LoginPrompt = {
      kind: params.kind,
      message,
      ...(params.kind === 'secret' && providerLabel !== undefined
        ? { title: `${providerLabel} API Key`, instruction: 'Paste your API key below.' }
        : {}),
      ...(typeof params.placeholder === 'string' ? { placeholder: params.placeholder } : {}),
      ...(Array.isArray(params.options)
        ? { options: params.options as LoginPrompt['options'] }
        : {}),
    };
    const dialog = new LoginDialog(prompt, { requestRender: () => {} });
    panels.push({ panel: dialog, dismissed: false });
    signal?.addEventListener('abort', () => dialog.cancel(), { once: true });
    try {
      return await dialog.whenDone();
    } finally {
      dismissTop();
    }
  };
  const host: AuthHost = {
    runtime,
    callbacks: { onAuth },
    signal: undefined,
    tui: { requestRender: () => {}, setTerminalColorSchemeNotifications: () => {} },
    add: (label, text) => rows.push(`${label}:${typeof text === 'string' ? text : ''}`),
    runBusy: async (action) => {
      await action();
    },
    showPanel: (panel) => {
      panels.push({ panel, dismissed: false });
    },
    dismissPanel: dismissTop,
    isClosing: () => false,
    editor: { getText: () => '', setText: () => {} },
    forgetAnnounced: () => {},
    takeBlockedPrompt: () => undefined,
    requestRender: () => {},
    refreshStats: async () => {},
  };
  return { host, panels, rows, asks };
}

/** Let the chain of promises a keystroke starts run to its next pause. */
async function settle(turns = 12): Promise<void> {
  for (let i = 0; i < turns; i += 1) await Promise.resolve();
}

/** Drive one panel with a key and let the flow react. */
async function press(panel: unknown, key: string): Promise<void> {
  (panel as { handleInput: (data: string) => void }).handleInput(key);
  await settle();
}

const plain = (component: unknown, width = 70) =>
  (component as { render: (width: number) => string[] })
    .render(width)
    .map(stripVTControlCharacters)
    .join('\n');

// ── 1. Back navigation ──────────────────────────────────────────────────────
// Esc at the API-key step declines the attempt, and a decline is a step back:
// the provider picker is offered again rather than the login ending.

test('Esc at the API-key step returns to the provider picker', async () => {
  const { runtime } = fakeRuntime('acme');
  const { host, panels, rows, asks } = fakeHost(runtime);
  const flow = signIn(host);
  await settle();

  assert.equal(panels.length, 1, 'the provider picker opens first');
  assert.ok(panels[0]!.panel instanceof OAuthSelectorComponent);
  await press(panels[0]!.panel, '\r');

  assert.equal(panels.length, 2, 'choosing the provider opens one login step');
  assert.ok(panels[1]!.panel instanceof LoginDialog, 'the step is the API-key prompt');
  assert.equal(panels[0]!.dismissed, true, 'the picker is dismissed while the step runs');
  assert.deepEqual(
    asks.map((ask) => ask.message),
    ['Acme API key'],
  );

  await press(panels[1]!.panel, '\x1b');
  assert.equal(panels.length, 3, 'Esc at the API-key step returns to the picker');
  assert.ok(panels[2]!.panel instanceof OAuthSelectorComponent);
  assert.equal(panels[1]!.dismissed, true, 'the declined step dismisses itself');
  assert.deepEqual(rows, [], 'a step back is not a cancellation row');

  // Esc at the picker itself ends the login, as it always did.
  await press(panels[2]!.panel, '\x1b');
  await flow;
  assert.equal(panels.length, 3, 'Esc at the picker closes the login');
  assert.equal(panels[2]!.dismissed, true);
});

test('a login the human abandoned still leaves a Cancelled row for the CLI host', async () => {
  const { runtime } = fakeRuntime('acme');
  const { host, panels, rows } = fakeHost(runtime);
  const abandoned = authenticateProvider(host, 'acme');
  await settle();
  await press(panels[0]!.panel, '\x1b');
  await abandoned;
  assert.deepEqual(rows, ['Login:Cancelled.']);
});

test('a confirmed key commits and the picker does not come back', async () => {
  const { runtime } = fakeRuntime('acme');
  const { host, panels, rows } = fakeHost(runtime);
  const flow = signIn(host);
  await settle();
  await press(panels[0]!.panel, '\r');
  for (const key of ['s', 'k', '-', '1']) await press(panels[1]!.panel, key);
  await press(panels[1]!.panel, '\r');
  await flow;
  assert.equal(panels.length, 2, 'a settled login offers no second picker');
  assert.deepEqual(rows, ['Logged in:acme']);
});

// ── 2. Letter shortcuts on the login-method select ──────────────────────────

const methodOptions = [
  { id: 'oauth', label: 'Log in with your account', description: 'Anthropic (Claude Pro/Max)' },
  { id: 'api-key', label: 'Use an API key', description: 'Anthropic API key' },
];

/** A select prompt the surface is currently showing, with its answers. */
function selectDialog(options: LoginPrompt['options'], message = 'How would you like to log in?') {
  const answers: (string | null)[] = [];
  const dialog = new LoginDialog({ kind: 'select', message, options }, { requestRender: () => {} });
  void dialog.whenDone().then((value) => answers.push(value));
  return { dialog, answers };
}

test('o and a pick the OAuth and API-key methods', async () => {
  const { dialog, answers } = selectDialog(methodOptions);
  await press(dialog, 'a');
  assert.deepEqual(answers, ['api-key'], 'a answers the API-key method');

  const second = selectDialog(methodOptions);
  await press(second.dialog, 'o');
  assert.deepEqual(second.answers, ['oauth'], 'o answers the OAuth method');
});

test('Enter prefers the OAuth method even when the list is API-key first', async () => {
  const { dialog, answers } = selectDialog([
    { id: 'api-key', label: 'Use an API key' },
    { id: 'oauth', label: 'Log in with your account' },
  ]);
  await press(dialog, '\r');
  assert.deepEqual(answers, ['oauth']);
});

test('a select with no OAuth row answers no o letter', async () => {
  const { dialog, answers } = selectDialog([
    { id: 'browser', label: 'Open a browser' },
    { id: 'device_code', label: 'Use a device code' },
  ]);
  await press(dialog, 'o');
  assert.deepEqual(answers, [], 'a Codex choice is untouched by the o/a letters');
  await press(dialog, '\r');
  assert.deepEqual(answers, ['browser'], 'Enter still takes the most preferred method');
});

test('the o/a letters are advertised on the select hint line', () => {
  const { dialog } = selectDialog(methodOptions);
  assert.match(plain(dialog), /o\/a/);
  const plain_ = selectDialog([
    { id: 'browser', label: 'Open a browser' },
    { id: 'device_code', label: 'Use a device code' },
  ]);
  assert.doesNotMatch(plain(plain_.dialog), /o\/a/);
});

// ── 3. Per-provider title, instruction, empty-input no-op ───────────────────

test('the API-key step is titled per provider with its instruction line', async () => {
  const { runtime } = fakeRuntime('acme');
  const { host, panels } = fakeHost(runtime);
  const abandoned = authenticateProvider(host, 'acme');
  await settle();
  const dialog = panels[0]!.panel as LoginDialog;
  const shown = plain(dialog);
  assert.match(shown, /Acme API Key/);
  assert.match(shown, /Paste your API key below\./);
  await press(dialog, '\x1b');
  await abandoned;
});

test('an empty answer keeps the API-key dialog open', async () => {
  const answers: (string | null)[] = [];
  const dialog = new LoginDialog(
    { kind: 'secret', message: 'Acme API key', title: 'Acme API Key' },
    { requestRender: () => {} },
  );
  void dialog.whenDone().then((value) => answers.push(value));
  await press(dialog, '\r');
  assert.deepEqual(answers, [], 'Enter on an empty input is a no-op, not a cancellation');
  await press(dialog, ' ');
  await press(dialog, '\r');
  assert.deepEqual(answers, [], 'whitespace alone is still no answer');
  await press(dialog, 'k');
  await press(dialog, '\r');
  assert.deepEqual(answers, ['k']);
});

// ── 4. Ambient credentials ──────────────────────────────────────────────────

test('the picker lists a provider ambient sources and explains them', () => {
  const selector = new OAuthSelectorComponent(
    'login',
    [
      {
        id: 'amazon-bedrock',
        name: 'Amazon Bedrock',
        authType: 'api_key',
        ambientSources: ['AWS_PROFILE (environment)', 'AWS access keys'],
      },
      { id: 'anthropic', name: 'Anthropic', authType: 'api_key' },
    ],
    () => {},
    () => {},
  );
  const shown = plain(selector);
  assert.match(shown, /Detected credential sources:/);
  assert.match(shown, /AWS_PROFILE \(environment\)/);
  assert.match(shown, /AWS access keys/);
  assert.match(shown, /This provider uses ambient credentials from your environment\./);
  assert.match(shown, /No manual login required - credentials are resolved automatically\./);

  // Moving to a provider that needs a login drops the notice.
  selector.handleInput('\x1b[B');
  assert.doesNotMatch(plain(selector), /ambient credentials from your environment/);
});

test('a provider with no ambient source still says no login is required', () => {
  const selector = new OAuthSelectorComponent(
    'login',
    [
      {
        id: 'ofm-opencode',
        name: 'OpenCode (free)',
        authType: 'api_key',
        ambientSources: [],
      },
    ],
    () => {},
    () => {},
  );
  const shown = plain(selector);
  assert.match(shown, /No ambient credential sources detected\./);
  assert.match(shown, /No manual login required - credentials are resolved automatically\./);
});

test('ambient sources are gathered for the login rows', async () => {
  const { runtime } = fakeRuntime('acme', 'ambient', ['AWS_PROFILE (environment)']);
  const { host } = fakeHost(runtime);
  const options = await buildLoginProviderOptions(host);
  assert.deepEqual(options[0]!.ambientSources, ['AWS_PROFILE (environment)']);
});

test('a provider needing a manual login carries no ambient notice', async () => {
  const { runtime } = fakeRuntime('acme', 'none', []);
  const { host } = fakeHost(runtime);
  const options = await buildLoginProviderOptions(host);
  assert.equal(options[0]!.ambientSources, undefined);
});
