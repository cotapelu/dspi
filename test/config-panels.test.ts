import { afterEach, describe, expect, it, vi } from 'vitest';
import { stripVTControlCharacters } from 'node:util';
import type { Keybinding } from '@earendil-works/pi-tui';
import { openConfigSelector } from '../src/interactive-mode/config-panels.ts';
import {
  ConfigSelectorComponent,
  type ConfigRow,
} from '../src/interactive-mode/components/config-selector.ts';
import { getAppKeybindings } from '../src/interactive-mode/keybindings.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

const KEY_DATA: Partial<Record<Keybinding, string>> = {
  'tui.select.down': '\x1b[B',
  'tui.select.confirm': '\r',
  'app.clear': '\x03',
};

const key = (binding: Keybinding): string => {
  const data = KEY_DATA[binding];
  expect(data, `no raw key data for ${binding}`).toBeDefined();
  expect(
    getAppKeybindings().matches(data as string, binding),
    `${binding} does not bind to ${JSON.stringify(data)}`
  ).toBe(true);
  return data as string;
};

const plain = (component: ConfigSelectorComponent, width = 90): string =>
  component.render(width).map(stripVTControlCharacters).join('\n');

const flush = () => new Promise((resolve) => setImmediate(resolve));

function makeCtx(overrides: { settings?: unknown; skills?: unknown } = {}) {
  const raw = {
    runtime: {
      ctx: {
        get: vi.fn((name: string) => {
          if (name === 'settings') return overrides.settings;
          if (name === 'skills') return overrides.skills;
          return undefined;
        }),
      },
    },
    options: { cwd: '/nonexistent-workspace' },
    tui: { requestRender: vi.fn(), terminal: { rows: 30 } },
    add: vi.fn(),
    showPanel: vi.fn(),
    dismissPanel: vi.fn(),
    runBusy: vi.fn().mockImplementation(async (fn: () => Promise<void>) => {
      await fn();
    }),
    themeController: {
      getThemeSetting: vi.fn(() => undefined),
      setThemeSetting: vi.fn().mockReturnValue({ success: true }),
      applyFromSettings: vi.fn(),
    },
    persistThemeSetting: vi.fn(),
  };
  return { ctx: raw as unknown as UIContext, raw };
}

function capturedPanel(raw: { showPanel: ReturnType<typeof vi.fn> }): ConfigSelectorComponent {
  const calls = raw.showPanel.mock.calls as [ConfigSelectorComponent][];
  return calls[0]?.[0] as ConfigSelectorComponent;
}

function moveUntilRow(
  panel: ConfigSelectorComponent,
  id: string,
  maxMoves = 12
): ConfigRow | undefined {
  for (let move = 0; move < maxMoves; move++) {
    if (panel.selectedRow()?.id === id) return panel.selectedRow();
    panel.handleInput(key('tui.select.down'));
  }
  return panel.selectedRow()?.id === id ? panel.selectedRow() : undefined;
}

describe('openConfigSelector', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('refuses to open when no source is attached', async () => {
    const { ctx, raw } = makeCtx();
    await openConfigSelector(ctx);
    expect(raw.add).toHaveBeenCalledWith(
      'Config',
      'Config browser unavailable — the settings service is not loaded yet.'
    );
    expect(raw.showPanel).not.toHaveBeenCalled();
  });

  it('opens with a notice when the profile has no configurable rows', async () => {
    const { ctx, raw } = makeCtx({
      settings: { describe: vi.fn().mockReturnValue([]) },
      skills: { list: vi.fn().mockResolvedValue([]) },
    });
    await openConfigSelector(ctx);
    expect(raw.showPanel).toHaveBeenCalledTimes(1);
    expect(plain(capturedPanel(raw))).toContain('No configurable plugin rows in this profile.');
  });

  it('notices a failing settings describe without crashing', async () => {
    const { ctx, raw } = makeCtx({
      settings: {
        describe: vi.fn().mockImplementation(() => {
          throw new Error('describe boom');
        }),
      },
      skills: { list: vi.fn().mockResolvedValue([]) },
    });
    await openConfigSelector(ctx);
    expect(plain(capturedPanel(raw))).toContain('Could not read settings namespaces:');
  });

  it('opens with a skills notice when only settings is attached', async () => {
    const { ctx, raw } = makeCtx({
      settings: { describe: vi.fn().mockReturnValue([]) },
    });
    await openConfigSelector(ctx);
    expect(raw.showPanel).toHaveBeenCalledTimes(1);
    // Notices join with " · " onto one line — render wide enough to avoid wrap.
    expect(plain(capturedPanel(raw), 200)).toContain(
      'Skills unavailable — the skills registry is not loaded yet.'
    );
  });

  it('fills skill rows lazily once the registry answers', async () => {
    const setRows = vi.spyOn(ConfigSelectorComponent.prototype, 'setRows');
    const { ctx, raw } = makeCtx({
      settings: { describe: vi.fn().mockReturnValue([]) },
      skills: {
        list: vi.fn().mockResolvedValue([
          {
            name: 'alpha',
            description: 'alpha description',
            source: 'user-dsh',
            path: '/p/SKILL.md',
          },
        ]),
      },
    });
    await openConfigSelector(ctx);
    await flush();
    const filled = setRows.mock.calls.find((call) =>
      (call[0] as ConfigRow[]).some((row) => row.id === 'alpha')
    );
    expect(filled).toBeDefined();
    expect(raw.tui.requestRender).toHaveBeenCalled();
  });

  it('reports a failing skill registry when the panel is still open', async () => {
    const { ctx, raw } = makeCtx({
      settings: { describe: vi.fn().mockReturnValue([]) },
      skills: {
        list: vi.fn().mockRejectedValue(new Error('registry boom')),
      },
    });
    await openConfigSelector(ctx);
    await vi.waitFor(() => {
      expect(raw.add).toHaveBeenCalledWith(
        'Config',
        expect.stringContaining('Could not read skills:')
      );
    });
  });

  it('stays silent when discovery is aborted before the registry answers', async () => {
    const setRows = vi.spyOn(ConfigSelectorComponent.prototype, 'setRows');
    let resolveList: ((records: unknown[]) => void) | undefined;
    const { ctx, raw } = makeCtx({
      settings: { describe: vi.fn().mockReturnValue([]) },
      skills: {
        list: vi.fn().mockImplementation(
          () =>
            new Promise((resolve) => {
              resolveList = resolve as (records: unknown[]) => void;
            })
        ),
      },
    });
    await openConfigSelector(ctx);
    capturedPanel(raw).handleInput(key('app.clear'));
    expect(raw.dismissPanel).toHaveBeenCalledWith(true);
    resolveList?.([{ name: 'alpha', description: 'd', source: 'user-dsh' }]);
    await flush();
    const filled = setRows.mock.calls.find((call) =>
      (call[0] as ConfigRow[]).some((row) => row.id === 'alpha')
    );
    expect(filled).toBeUndefined();
    expect(raw.add).not.toHaveBeenCalledWith('Config', expect.anything());
  });

  it('hands a theme row over to the theme picker', async () => {
    const { ctx, raw } = makeCtx({
      settings: { describe: vi.fn().mockReturnValue([]) },
      skills: { list: vi.fn().mockResolvedValue([]) },
    });
    await openConfigSelector(ctx);
    // The Built-in group sorts first, so the initial cursor is a theme row.
    expect(capturedPanel(raw).selectedRow()?.kind).toBe('themes');
    capturedPanel(raw).handleInput(key('tui.select.confirm'));
    expect(raw.dismissPanel).toHaveBeenCalled();
    // openThemePicker mounts the theme selector asynchronously.
    await vi.waitFor(() => expect(raw.showPanel).toHaveBeenCalledTimes(2));
  });

  it('routes a namespace row to the profile patch-file hint', async () => {
    const { ctx, raw } = makeCtx({
      settings: { describe: vi.fn().mockReturnValue([{ ns: 'llm-pi-ai', revision: 1 }]) },
      skills: { list: vi.fn().mockResolvedValue([]) },
    });
    await openConfigSelector(ctx);
    const panel = capturedPanel(raw);
    expect(moveUntilRow(panel, 'llm-pi-ai')).toBeDefined();
    panel.handleInput(key('tui.select.confirm'));
    expect(raw.runBusy).toHaveBeenCalled();
    expect(raw.add).toHaveBeenCalledWith(
      'Config',
      expect.stringContaining("edit it in your profile's patch file")
    );
  });

  it('routes a skill row to its invocation hint', async () => {
    const { ctx, raw } = makeCtx({
      settings: { describe: vi.fn().mockReturnValue([]) },
      skills: {
        list: vi.fn().mockResolvedValue([
          {
            name: 'alpha',
            description: 'alpha description',
            source: 'user-dsh',
            path: '/home/x/.dsh/skills/alpha/SKILL.md',
          },
        ]),
      },
    });
    await openConfigSelector(ctx);
    await flush();
    const panel = capturedPanel(raw);
    expect(moveUntilRow(panel, 'alpha')).toBeDefined();
    panel.handleInput(key('tui.select.confirm'));
    expect(raw.add).toHaveBeenCalledWith(
      'Skills',
      expect.stringContaining('alpha — alpha description · invoke with /skill:alpha')
    );
  });
});
