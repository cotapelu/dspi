/**
 * Settings and panel-opener commands (`/settings`, `/config`, panel openers),
 * split out of ./ui-commands.ts.
 */

import type { UIContext } from './ui-types.ts';
import { HANDLED, saveUiSettings, type CommandResult } from './commands-core.ts';

/** Apply one toggle flip: persist it, mirror it to the tool log, announce it. */
function applySettingsToggle(ctx: UIContext, key: string, value: boolean): void {
  if (key === 'confirmExit') {
    ctx.uiSettings.confirmExit = value;
    void saveUiSettings(ctx);
    ctx.add('Settings', `Confirm on exit: ${value ? 'on' : 'off'}`);
  } else if (key === 'autoResizeImages') {
    ctx.uiSettings.autoResizeImages = value;
    ctx.toolLog.imageSettings.autoResizeImages = value;
    void saveUiSettings(ctx);
    ctx.add('Settings', `Auto-resize images: ${value ? 'on' : 'off'}`);
  } else if (key === 'blockImages') {
    ctx.uiSettings.blockImages = value;
    ctx.toolLog.imageSettings.blockImages = value;
    void saveUiSettings(ctx);
    ctx.add('Settings', `Block images: ${value ? 'on' : 'off'}`);
  }
}

/** Apply one select cycle: persist it, mirror it where it is read, announce it. */
function applySettingsSelect(ctx: UIContext, key: string, value: string): void {
  if (key === 'mermaidMode') {
    ctx.uiSettings.mermaidMode = value as import('./settings-store.ts').MermaidMode;
    ctx.mermaidMode.current = value as import('./settings-store.ts').MermaidMode;
    void saveUiSettings(ctx);
    ctx.add('Settings', `Mermaid diagrams: ${value}`);
  } else if (key === 'showImages') {
    ctx.uiSettings.showImages = value === 'true';
    void saveUiSettings(ctx);
    ctx.add('Settings', `Show images: ${value}`);
  } else if (key === 'imageWidthCells') {
    ctx.uiSettings.imageWidthCells = parseInt(value, 10) || 40;
    ctx.toolLog.imageSettings.imageWidthCells = ctx.uiSettings.imageWidthCells;
    void saveUiSettings(ctx);
    ctx.add('Settings', `Image width: ${ctx.uiSettings.imageWidthCells} cells`);
  }
}

/** The rows that open another selector instead of flipping a stored value. */
function activateSettingsRow(ctx: UIContext, key: string): boolean {
  if (key === 'theme') {
    ctx.openThemePicker();
    return true;
  }
  if (key === 'submenu') {
    void ctx.openSettingsSubmenu();
    return true;
  }
  if (key === 'showImages') {
    void ctx.openShowImagesSelector();
    return true;
  }
  return false;
}

export async function cmdSettings(
  ctx: UIContext,
  trimmed: string
): Promise<CommandResult | undefined> {
  if (trimmed !== '/settings') return undefined;
  const { SettingsSelectorComponent } = await import('./settings-selector.ts');
  const settings = new SettingsSelectorComponent(ctx.tui, {
    currentTheme: (await import('./theme.ts')).currentThemeName_(),
    confirmExit: ctx.uiSettings.confirmExit,
    mermaidMode: ctx.uiSettings.mermaidMode,
    onToggle: (key: string, value: boolean) => applySettingsToggle(ctx, key, value),
    onSelect: (key: string, value: string) => applySettingsSelect(ctx, key, value),
  });
  settings.onActivate = (key: string) => activateSettingsRow(ctx, key);
  settings.onCancel = ctx.dismissPanel;
  ctx.showPanel(settings);
  return HANDLED;
}

/** Panels that only open a picker — the mutation happens inside the picker. */
const PANEL_OPENERS: Record<string, (ctx: UIContext) => void> = {
  '/scoped-models': (ctx) => void ctx.openScopedModelsPicker(),
  '/config': (ctx) => void ctx.openConfigSelector(),
  '/tree': (ctx) => void ctx.openTreeSelector(),
  '/todo': (ctx) => void ctx.openTodoPanel(),
  '/agents': (ctx) => void ctx.openSubagentPanel(),
  '/trust': (ctx) => void ctx.openTrustSelector(),
  '/import': (ctx) => void ctx.openImportSession(),
};

export async function cmdPanelOpeners(
  ctx: UIContext,
  trimmed: string
): Promise<CommandResult | undefined> {
  const open = PANEL_OPENERS[trimmed];
  if (open === undefined) return undefined;
  open(ctx);
  return HANDLED;
}
