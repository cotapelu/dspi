import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  pickModel,
  pickProviderModel,
  saveModelDefault,
  type ModelPickerHost,
} from '../src/interactive-mode/model-picker.ts';
import { preferencesPath } from '../src/runtime/preferences.ts';

// The selector component is loaded through a dynamic import inside pickModel;
// mock it so the test can drive every callback the flow wires instead of
// emulating terminal keys against the real selector UI.
const hoisted = vi.hoisted(() => ({
  selectorArgs: [] as unknown[][],
}));
vi.mock('../src/interactive-mode/model-selector.ts', () => ({
  ModelSelectorComponent: class {
    dispose = vi.fn();
    constructor(...args: unknown[]) {
      hoisted.selectorArgs.push(args);
    }
  },
}));

let tempHome: string | undefined;

async function makeTempHome(): Promise<string> {
  tempHome = await mkdtemp(join(tmpdir(), 'dspi-model-picker-'));
  return tempHome;
}

afterEach(async () => {
  if (tempHome !== undefined) {
    await rm(tempHome, { recursive: true, force: true });
    tempHome = undefined;
  }
});

function makeHost(overrides: { dshHome?: string; selection?: unknown } = {}) {
  const raw = {
    runtime: {
      selection: vi.fn().mockReturnValue(overrides.selection),
      authProviders: vi.fn().mockReturnValue([{ value: 'kilo' }]),
      testModelConnection: vi.fn().mockResolvedValue(undefined),
      session: { id: 'sess-1' },
    },
    dshHome: overrides.dshHome,
    tui: { requestRender: vi.fn() },
    add: vi.fn(),
    showPanel: vi.fn(),
    dismissPanel: vi.fn(),
    hasOverlays: vi.fn().mockReturnValue(false),
    connect: vi.fn().mockResolvedValue(undefined),
    switchModel: vi.fn().mockResolvedValue(undefined),
    select: vi.fn(),
  };
  return { host: raw as unknown as ModelPickerHost, raw };
}

describe('saveModelDefault', () => {
  it('persists the provider/model pair and announces it', async () => {
    const home = await makeTempHome();
    const { host, raw } = makeHost({ dshHome: home });
    await saveModelDefault(host, { provider: 'kilo', id: 'm-1' });
    const saved = JSON.parse(await readFile(preferencesPath(home), 'utf8')) as {
      provider: string;
      model: string;
    };
    expect(saved).toMatchObject({ provider: 'kilo', model: 'm-1' });
    expect(raw.add).toHaveBeenCalledWith('Model', 'Default: kilo/m-1');
  });

  it('keeps the active effort when saving the current route', async () => {
    const home = await makeTempHome();
    const { host } = makeHost({
      dshHome: home,
      selection: { provider: 'kilo', model: 'm-1', effort: 'high' },
    });
    await saveModelDefault(host, { provider: 'kilo', id: 'm-1' });
    const saved = JSON.parse(await readFile(preferencesPath(home), 'utf8')) as {
      effort?: string;
    };
    expect(saved.effort).toBe('high');
  });

  it('reports write failures instead of throwing', async () => {
    const { host, raw } = makeHost({ dshHome: '/dev/null/nope' });
    await expect(saveModelDefault(host, { provider: 'kilo', id: 'm-1' })).resolves.toBeUndefined();
    expect(raw.add.mock.calls[0]?.[0]).toBe('Error');
    expect(typeof raw.add.mock.calls[0]?.[1]).toBe('string');
  });
});

describe('pickProviderModel', () => {
  it('selects from the provider model list and switches on choice', async () => {
    const { host, raw } = makeHost();
    let onSelect: ((value: string) => void) | undefined;
    raw.select.mockImplementation((items: unknown[], title: string, select) => {
      onSelect = select as (value: string) => void;
      return { onCancel: undefined } as unknown as ReturnType<ModelPickerHost['select']>;
    });

    await pickProviderModel(host, 'kilo', 'sess-9');

    expect(raw.select).toHaveBeenCalledTimes(1);
    const [items, title, , , searchable] = raw.select.mock.calls[0] as [
      { value: string; label: string; description: string }[],
      string,
      unknown,
      unknown,
      boolean,
    ];
    expect(title).toBe('Models');
    expect(searchable).toBe(true);
    expect(items.length).toBeGreaterThan(0);
    expect(items[0]).toEqual({
      value: expect.any(String),
      label: expect.any(String),
      description: expect.any(String),
    });

    onSelect?.('m-1');
    expect(raw.dismissPanel).toHaveBeenCalledWith(true);
    expect(raw.switchModel).toHaveBeenCalledWith(
      { provider: 'kilo', model: 'm-1' },
      { sessionId: 'sess-9', notifyModel: true }
    );
  });

  it('cancel closes the picker and reopens the full model picker without a parent', async () => {
    const home = await makeTempHome();
    const { host, raw } = makeHost({ dshHome: home });
    raw.select.mockReturnValue({} as unknown as ReturnType<ModelPickerHost['select']>);

    await pickProviderModel(host, 'kilo');
    // pickProviderModel assigned the real cancel handler to the returned picker.
    const picker = raw.select.mock.results[0]?.value as { onCancel?: () => void };
    picker.onCancel?.();

    expect(raw.dismissPanel).toHaveBeenCalledWith();
    // No parent overlay: the full model picker reopens (showPanel runs).
    await vi.waitFor(() => expect(raw.showPanel).toHaveBeenCalledTimes(1));
  });

  it('cancel keeps the parent picker when overlays remain', async () => {
    const home = await makeTempHome();
    const { host, raw } = makeHost({ dshHome: home });
    raw.hasOverlays.mockReturnValue(true);
    raw.select.mockReturnValue({ onCancel: undefined } as unknown as ReturnType<
      ModelPickerHost['select']
    >);

    await pickProviderModel(host, 'kilo');
    const picker = raw.select.mock.results[0]?.value as { onCancel?: () => void };
    picker.onCancel?.();

    expect(raw.dismissPanel).toHaveBeenCalledWith();
    expect(raw.showPanel).not.toHaveBeenCalled();
  });
});

describe('pickModel', () => {
  it('shows the model selector panel for the current session', async () => {
    hoisted.selectorArgs.length = 0;
    const home = await makeTempHome();
    const { host, raw } = makeHost({
      dshHome: home,
      selection: { provider: 'kilo', model: 'm-1' },
    });
    await writeFile(preferencesPath(home), JSON.stringify({ provider: 'kilo', model: 'saved-m' }));

    await pickModel(host);

    expect(raw.showPanel).toHaveBeenCalledTimes(1);
    expect(raw.showPanel.mock.calls[0]?.[0]).toBeTruthy();
    expect(hoisted.selectorArgs).toHaveLength(1);
  });

  it('defaults the session id from the runtime session', async () => {
    const home = await makeTempHome();
    const { host, raw } = makeHost({ dshHome: home });
    await pickModel(host);
    expect(raw.showPanel).toHaveBeenCalledTimes(1);
  });

  // Constructor layout: (tui, current, catalogRuntime, scopedModels,
  // onModelSelect, onClose, '', onSavedAsDefault, defaultModel, onTestConnection)
  type SelectorArgs = {
    onModelSelect(model: { provider: string; id: string }): void;
    onClose(): void;
    onSavedAsDefault(model: { provider: string; id: string }): void;
    onTestConnection(model: { provider: string; id: string }): void;
  };

  async function openSelector(
    overrides: { selection?: unknown; saved?: { provider: string; model: string } } = {}
  ): Promise<{ host: ModelPickerHost; raw: Record<string, unknown>; cb: SelectorArgs }> {
    hoisted.selectorArgs.length = 0;
    const home = await makeTempHome();
    const { host, raw } = makeHost({ dshHome: home, selection: overrides.selection });
    if (overrides.saved !== undefined) {
      await writeFile(preferencesPath(home), JSON.stringify(overrides.saved));
    }
    await pickModel(host);
    await vi.waitFor(() => expect(hoisted.selectorArgs).toHaveLength(1));
    const args = hoisted.selectorArgs[0] as unknown[];
    return {
      host,
      raw,
      cb: {
        onModelSelect: args[4] as SelectorArgs['onModelSelect'],
        onClose: args[5] as SelectorArgs['onClose'],
        onSavedAsDefault: args[7] as SelectorArgs['onSavedAsDefault'],
        onTestConnection: args[9] as SelectorArgs['onTestConnection'],
      },
    };
  }

  it('passes the current selection and the saved default through', async () => {
    const { raw } = await openSelector({
      selection: { provider: 'kilo', model: 'm-1' },
      saved: { provider: 'kilo', model: 'saved-m' },
    });
    const args = hoisted.selectorArgs[0] as unknown[];
    expect(args[1]).toEqual({ provider: 'kilo', id: 'm-1', name: 'm-1' });
    expect(args[8]).toEqual({ provider: 'kilo', id: 'saved-m', name: 'saved-m' });
    expect(raw.showPanel).toHaveBeenCalledOnce();
  });

  it('switches the model and closes the panel on selection', async () => {
    const { raw, cb } = await openSelector({ selection: undefined });
    cb.onModelSelect({ provider: 'kilo', id: 'm-2' });
    expect(raw.dismissPanel).toHaveBeenCalledOnce();
    expect(raw.switchModel).toHaveBeenCalledWith(
      { provider: 'kilo', model: 'm-2' },
      { sessionId: 'sess-1', notifyModel: true }
    );
  });

  it('closes the panel on the close callback', async () => {
    const { raw, cb } = await openSelector();
    cb.onClose();
    expect(raw.dismissPanel).toHaveBeenCalledOnce();
  });

  it('persists the pair on save-as-default', async () => {
    const { raw, cb } = await openSelector();
    cb.onSavedAsDefault({ provider: 'kilo', id: 'm-9' });
    await vi.waitFor(() => expect(raw.add).toHaveBeenCalledWith('Model', 'Default: kilo/m-9'));
  });

  it('tests a connection successfully', async () => {
    const { raw, cb } = await openSelector();
    cb.onTestConnection({ provider: 'kilo', id: 'm-1' });
    await vi.waitFor(() =>
      expect(raw.add).toHaveBeenCalledWith('Test Connection', '✓ kilo/m-1 connected successfully')
    );
    expect(
      (raw.runtime as { testModelConnection: ReturnType<typeof vi.fn> }).testModelConnection
    ).toHaveBeenCalledWith('kilo', 'm-1');
  });

  it('reports a failed connection test', async () => {
    hoisted.selectorArgs.length = 0;
    const home = await makeTempHome();
    const { host, raw } = makeHost({ dshHome: home });
    vi.mocked(
      (raw.runtime as { testModelConnection: ReturnType<typeof vi.fn> }).testModelConnection
    ).mockRejectedValue(new Error('handshake refused'));
    await pickModel(host);
    await vi.waitFor(() => expect(hoisted.selectorArgs).toHaveLength(1));
    const args = hoisted.selectorArgs[0] as unknown[];
    (args[9] as (m: { provider: string; id: string }) => void)({
      provider: 'kilo',
      id: 'm-1',
    });
    await vi.waitFor(() =>
      expect(raw.add).toHaveBeenCalledWith(
        'Test Connection',
        '✗ kilo/m-1 failed: handshake refused'
      )
    );
  });
});
