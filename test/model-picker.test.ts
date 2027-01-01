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
    const home = await makeTempHome();
    const { host, raw } = makeHost({
      dshHome: home,
      selection: { provider: 'kilo', model: 'm-1' },
    });
    await writeFile(preferencesPath(home), JSON.stringify({ provider: 'kilo', model: 'saved-m' }));

    await pickModel(host);

    expect(raw.showPanel).toHaveBeenCalledTimes(1);
    expect(raw.showPanel.mock.calls[0]?.[0]).toBeTruthy();
  });

  it('defaults the session id from the runtime session', async () => {
    const home = await makeTempHome();
    const { host, raw } = makeHost({ dshHome: home });
    await pickModel(host);
    expect(raw.showPanel).toHaveBeenCalledTimes(1);
  });
});
