import { Container, Text, Spacer, matchesKey } from '@earendil-works/pi-tui';
import { theme, accent, dim } from './theme.ts';
import { DynamicBorder } from './components/index.ts';
import { keyHint } from './keybinding-hints.ts';
import { keybindingsConfigPath } from './keybindings.ts';
import { packageVersion } from './utils/version.ts';

/**
 * Settings categories.
 *
 * The first five are the original lazydsh tabs (General, Appearance,
 * Keybindings, Extensions, About); the rest carry the wider pi-coding-agent
 * preference surface. Keeping the originals first preserves the tab order
 * (and therefore the key sequences) the existing tests rely on.
 */
export type SettingsCategory =
  | 'general'
  | 'appearance'
  | 'keybindings'
  | 'extensions'
  | 'about'
  | 'model'
  | 'images'
  | 'skills'
  | 'steering'
  | 'transport'
  | 'thinking'
  | 'changelog'
  | 'editor'
  | 'terminal';

/** Value a settings item can hold: boolean toggle, string option, or number. */
export type SettingsValue = boolean | string | number;

/** One selectable option rendered for a `select`-type setting. */
export interface SettingsOption {
  value: SettingsValue;
  label: string;
}

interface SettingsItem {
  key: string;
  label: string;
  description: string;
  category: SettingsCategory;
  type: 'toggle' | 'select' | 'text' | 'info';
  value?: SettingsValue;
  options?: SettingsOption[];
  onChange?: (value: SettingsValue) => void;
}

/** Settings selector component. */
export class SettingsSelectorComponent extends Container {
  readonly capturesViewportInput = true;
  private _focused = false;
  private currentCategory: SettingsCategory = 'general';
  private selectedIndex = 0;
  private items: SettingsItem[] = [];
  private filteredItems: SettingsItem[] = [];
  private categories: { key: SettingsCategory; label: string }[] = [
    { key: 'general', label: 'General' },
    { key: 'appearance', label: 'Appearance' },
    { key: 'keybindings', label: 'Keybindings' },
    { key: 'extensions', label: 'Extensions' },
    { key: 'about', label: 'About' },
    { key: 'model', label: 'Model' },
    { key: 'images', label: 'Images' },
    { key: 'skills', label: 'Skills' },
    { key: 'steering', label: 'Steering' },
    { key: 'transport', label: 'Transport' },
    { key: 'thinking', label: 'Thinking' },
    { key: 'changelog', label: 'Changelog' },
    { key: 'editor', label: 'Editor' },
    { key: 'terminal', label: 'Terminal' },
  ];

  private tui: { requestRender: () => void };

  onCancel?: () => void;

  /**
   * Called on Enter for any item. Return `true` when the launcher handled the
   * activation itself (the built-in toggle/cycle is then skipped).
   */
  onActivate?: (key: string) => boolean | void;

  /** Called after a toggle flipped, with the new value. */
  onToggle?: (key: string, value: boolean) => void;

  /** Called after a select item cycled, with the new value. */
  onSelect?: (key: string, value: string) => void;

  /**
   * Extra values the launcher injects so the panel shows real state instead of
   * the placeholder defaults compiled into the component. `onToggle` fires for
   * every toggle flip so the launcher can persist the change.
   */
  constructor(
    tui: { requestRender: () => void },
    options: {
      currentTheme?: string;
      version?: string;
      confirmExit?: boolean;
      mermaidMode?: string;
      autoCompact?: boolean;
      defaultModel?: string;
      thinkingLevel?: string;
      hideThinkingBlock?: boolean;
      modelThinkingLevels?: Record<string, string[]>;
      showImages?: boolean;
      imageWidthCells?: number;
      autoResizeImages?: boolean;
      blockImages?: boolean;
      enableSkillCommands?: boolean;
      steeringMode?: string;
      followUpMode?: string;
      transport?: string;
      sessionShareDestination?: string;
      httpIdleTimeoutMs?: number;
      cacheWarmingMode?: string;
      terminalTheme?: string;
      mermaidRenderingMode?: string;
      collapseChangelog?: boolean;
      doubleEscapeAction?: string;
      treeFilterMode?: string;
      showHardwareCursor?: boolean;
      defaultProjectTrust?: string;
      editorPaddingX?: number;
      outputPad?: number;
      autocompleteMaxVisible?: number;
      quietStartup?: boolean | 'header';
      clearOnShrink?: boolean;
      showTerminalProgress?: boolean;
      tuiMode?: string;
      fullscreenExitOutput?: string;
      fullscreenScrollbar?: string;
      fullscreenCopyOnSelect?: boolean;
      fullscreenWheelScrollLines?: number;
      warnings?: Record<string, boolean>;
      notices?: Record<string, boolean>;
      onToggle?: (key: string, value: boolean) => void;
      onSelect?: (key: string, value: string) => void;
    } = {},
  ) {
    super();
    this.tui = tui;
    this.onToggle = options.onToggle;
    this.onSelect = options.onSelect;
    this.initializeItems(options);
    this.rebuild();
  }

  get focused(): boolean {
    return this._focused;
  }

  set focused(value: boolean) {
    this._focused = value;
  }

  private initializeItems(options: {
    currentTheme?: string;
    version?: string;
    confirmExit?: boolean;
    mermaidMode?: string;
    autoCompact?: boolean;
    defaultModel?: string;
    thinkingLevel?: string;
    hideThinkingBlock?: boolean;
    modelThinkingLevels?: Record<string, string[]>;
    showImages?: boolean;
    imageWidthCells?: number;
    autoResizeImages?: boolean;
    blockImages?: boolean;
    enableSkillCommands?: boolean;
    steeringMode?: string;
    followUpMode?: string;
    transport?: string;
    sessionShareDestination?: string;
    httpIdleTimeoutMs?: number;
    cacheWarmingMode?: string;
    terminalTheme?: string;
    mermaidRenderingMode?: string;
    collapseChangelog?: boolean;
    doubleEscapeAction?: string;
    treeFilterMode?: string;
    showHardwareCursor?: boolean;
    defaultProjectTrust?: string;
    editorPaddingX?: number;
    outputPad?: number;
    autocompleteMaxVisible?: number;
    quietStartup?: boolean | 'header';
    clearOnShrink?: boolean;
    showTerminalProgress?: boolean;
    tuiMode?: string;
    fullscreenExitOutput?: string;
    fullscreenScrollbar?: string;
    fullscreenCopyOnSelect?: boolean;
    fullscreenWheelScrollLines?: number;
    warnings?: Record<string, boolean>;
    notices?: Record<string, boolean>;
  }): void {
    this.items = [
      // ── General ── (original tab: confirmExit first, autoCompact as info)
      {
        key: 'autoCompact',
        label: 'Auto-compact context',
        description: 'On when the DSH context policy decides — not a TUI setting',
        category: 'general',
        type: 'info',
      },
      {
        key: 'confirmExit',
        label: 'Confirm on exit',
        description: 'Ask for confirmation when pressing Ctrl+D or an idle Ctrl+C',
        category: 'general',
        type: 'toggle',
        value: options.confirmExit ?? false,
      },

      // ── Appearance ── (original tab order)
      {
        key: 'theme',
        label: 'Theme',
        description: 'Color theme for the UI',
        category: 'appearance',
        type: 'select',
        value: options.currentTheme ?? 'default',
        options: [
          { value: 'default', label: 'Default (dark)' },
          { value: 'light', label: 'Light' },
        ],
      },
      {
        key: 'transparentBackground',
        label: 'Background',
        description: 'Set by the active theme — edit its JSON for a transparent background',
        category: 'appearance',
        type: 'info',
      },
      {
        key: 'mermaidMode',
        label: 'Mermaid diagrams',
        description: 'Render ```mermaid blocks as Unicode diagrams — never, on completion, or live',
        category: 'appearance',
        type: 'select',
        value: options.mermaidMode ?? 'final',
        options: [
          { value: 'off', label: 'off' },
          { value: 'final', label: 'final (on completion)' },
          { value: 'streaming', label: 'streaming (live)' },
        ],
      },
      {
        key: 'showLineNumbers',
        label: 'Line numbers in code',
        description: 'Not rendered by the Markdown component — theme and colors only',
        category: 'appearance',
        type: 'info',
      },
      {
        key: 'showImages',
        label: 'Show images',
        description: 'Display images inline in the terminal',
        category: 'appearance',
        type: 'select',
        value: options.showImages ?? true,
        options: [
          { value: true, label: 'Yes' },
          { value: false, label: 'No' },
        ],
      },
      {
        key: 'imageWidthCells',
        label: 'Image width (cells)',
        description: 'Width of inline images in terminal cells',
        category: 'appearance',
        type: 'text',
        value: options.imageWidthCells ?? 40,
      },
      {
        key: 'autoResizeImages',
        label: 'Auto-resize images',
        description: 'Automatically resize images to fit terminal width',
        category: 'appearance',
        type: 'toggle',
        value: options.autoResizeImages ?? true,
      },
      {
        key: 'blockImages',
        label: 'Block images',
        description: 'Block all images from being displayed',
        category: 'appearance',
        type: 'toggle',
        value: options.blockImages ?? false,
      },
      {
        key: 'submenu',
        label: 'Settings submenu',
        description: 'Open submenu for additional settings',
        category: 'appearance',
        type: 'info',
      },

      // ── Keybindings ──
      {
        key: 'keybindings',
        label: 'Configure keybindings',
        description: 'Open keybindings configuration file',
        category: 'keybindings',
        type: 'info',
      },

      // ── Extensions ──
      {
        key: 'extensions',
        label: 'Manage extensions',
        description: 'View and configure installed extensions',
        category: 'extensions',
        type: 'info',
      },

      // ── About ──
      {
        key: 'version',
        label: 'Version',
        description: 'lazydsh version information',
        category: 'about',
        type: 'info',
        value: options.version ?? packageVersion(),
      },
      {
        key: 'github',
        label: 'GitHub repository',
        description: 'Open lazydsh on GitHub',
        category: 'about',
        type: 'info',
      },
      {
        key: 'license',
        label: 'License',
        description: 'MIT License',
        category: 'about',
        type: 'info',
      },

      // ── Model ── (new categories)
      {
        key: 'autoCompact',
        label: 'Auto-compact context',
        description: 'On when the DSH context policy decides — not a TUI setting',
        category: 'model',
        type: 'info',
      },
      {
        key: 'defaultModel',
        label: 'Default model',
        description:
          'Stored only — the model is picked at launch (--provider/--model or preferences)',
        category: 'model',
        type: 'info',
      },
      {
        key: 'thinkingLevel',
        label: 'Thinking level',
        description: 'Stored only — set reasoning per session with /effort',
        category: 'model',
        type: 'info',
      },
      {
        key: 'modelThinkingLevels',
        label: 'Per-model thinking levels',
        description: 'Configure per-model reasoning effort overrides',
        category: 'model',
        type: 'info',
      },

      // ── Images ──
      {
        key: 'showImages',
        label: 'Show images',
        description: 'Display images inline in the terminal',
        category: 'images',
        type: 'select',
        value: options.showImages ?? true,
        options: [
          { value: true, label: 'Yes' },
          { value: false, label: 'No' },
        ],
      },
      {
        key: 'imageWidthCells',
        label: 'Image width (cells)',
        description: 'Width of inline images in terminal cells',
        category: 'images',
        type: 'text',
        value: options.imageWidthCells ?? 40,
      },
      {
        key: 'autoResizeImages',
        label: 'Auto-resize images',
        description: 'Automatically resize images to fit terminal width',
        category: 'images',
        type: 'toggle',
        value: options.autoResizeImages ?? true,
      },
      {
        key: 'blockImages',
        label: 'Block images',
        description: 'Block all images from being displayed',
        category: 'images',
        type: 'toggle',
        value: options.blockImages ?? false,
      },

      // ── Skills ──
      {
        key: 'enableSkillCommands',
        label: 'Enable skill commands',
        description: 'Stored only — skills are loaded by DSH; no toggle yet',
        category: 'skills',
        type: 'info',
      },

      // ── Steering/FollowUp ──
      {
        key: 'steeringMode',
        label: 'Steering mode',
        description: 'Stored only — mid-turn steering is not configurable yet',
        category: 'steering',
        type: 'info',
      },
      {
        key: 'followUpMode',
        label: 'Follow-up mode',
        description: 'Stored only — follow-ups queue after the turn',
        category: 'steering',
        type: 'info',
      },

      // ── Transport ──
      {
        key: 'transport',
        label: 'Transport',
        description: 'Stored only — transport is chosen by the provider runtime',
        category: 'transport',
        type: 'info',
      },
      {
        key: 'sessionShareDestination',
        label: 'Session share destination',
        description: 'Stored only — share target is not configurable yet',
        category: 'transport',
        type: 'info',
      },
      {
        key: 'httpIdleTimeoutMs',
        label: 'HTTP idle timeout (ms)',
        description: 'Stored only — owned by the HTTP transport',
        category: 'transport',
        type: 'info',
      },
      {
        key: 'cacheWarmingMode',
        label: 'Cache warming mode',
        description: 'Stored only — cache warming is provider-managed',
        category: 'transport',
        type: 'info',
      },

      // ── Thinking ──
      {
        key: 'thinkingLevel',
        label: 'Thinking level',
        description: 'Stored only — set reasoning per session with /effort',
        category: 'thinking',
        type: 'info',
      },
      {
        key: 'hideThinkingBlock',
        label: 'Hide thinking block',
        description: 'Collapse reasoning blocks by default',
        category: 'thinking',
        type: 'toggle',
        value: options.hideThinkingBlock ?? false,
      },
      {
        key: 'modelThinkingLevels',
        label: 'Per-model thinking levels',
        description: 'Per-model reasoning effort overrides',
        category: 'thinking',
        type: 'info',
      },

      // ── Changelog ──
      {
        key: 'collapseChangelog',
        label: 'Collapse changelog',
        description: 'Stored only — changelog opens via /changelog only',
        category: 'changelog',
        type: 'info',
      },

      // ── Editor ──
      {
        key: 'doubleEscapeAction',
        label: 'Double escape action',
        description: 'Stored only — double-Escape behavior is fixed for now',
        category: 'editor',
        type: 'info',
      },
      {
        key: 'treeFilterMode',
        label: 'Tree filter mode',
        description: 'Stored only — filter is chosen inside the tree view',
        category: 'editor',
        type: 'info',
      },
      {
        key: 'showHardwareCursor',
        label: 'Show hardware cursor',
        description: 'Show terminal hardware cursor in editor',
        category: 'editor',
        type: 'toggle',
        value: options.showHardwareCursor ?? true,
      },
      {
        key: 'defaultProjectTrust',
        label: 'Default project trust',
        description: 'Stored only — trust is decided per project via /trust',
        category: 'editor',
        type: 'info',
      },
      {
        key: 'editorPaddingX',
        label: 'Editor padding X',
        description: 'Horizontal padding inside the editor',
        category: 'editor',
        type: 'text',
        value: options.editorPaddingX ?? 1,
      },
      {
        key: 'outputPad',
        label: 'Output padding',
        description: 'Stored only — output padding is fixed',
        category: 'editor',
        type: 'info',
      },
      {
        key: 'autocompleteMaxVisible',
        label: 'Autocomplete max visible',
        description: 'Maximum autocomplete suggestions to show',
        category: 'editor',
        type: 'text',
        value: options.autocompleteMaxVisible ?? 10,
      },

      // ── Terminal ──
      {
        key: 'clearOnShrink',
        label: 'Clear on shrink',
        description: 'Stored only — not wired in this build',
        category: 'terminal',
        type: 'info',
      },
      {
        key: 'showTerminalProgress',
        label: 'Show terminal progress',
        description: 'Stored only — terminal title progress is not wired yet',
        category: 'terminal',
        type: 'info',
      },
      {
        key: 'tuiMode',
        label: 'TUI mode',
        description: 'Stored only — fullscreen is the only wired mode',
        category: 'terminal',
        type: 'info',
      },
      {
        key: 'fullscreenExitOutput',
        label: 'Fullscreen exit output',
        description: 'Not supported by this terminal backend',
        category: 'terminal',
        type: 'info',
      },
      {
        key: 'fullscreenScrollbar',
        label: 'Fullscreen scrollbar',
        description: 'Not supported by this terminal backend',
        category: 'terminal',
        type: 'info',
      },
      {
        key: 'fullscreenCopyOnSelect',
        label: 'Fullscreen copy on select',
        description: 'Copy selection to clipboard on mouse release',
        category: 'terminal',
        type: 'toggle',
        value: options.fullscreenCopyOnSelect ?? true,
      },
      {
        key: 'fullscreenWheelScrollLines',
        label: 'Fullscreen wheel scroll lines',
        description: 'Lines to scroll per mouse wheel notch in fullscreen',
        category: 'terminal',
        type: 'text',
        value: options.fullscreenWheelScrollLines ?? 3,
      },
    ];
    this.filterItems();
  }

  private filterItems(): void {
    this.filteredItems = this.items.filter((item) => item.category === this.currentCategory);
    this.selectedIndex = Math.min(this.selectedIndex, Math.max(0, this.filteredItems.length - 1));
  }

  private rebuild(): void {
    this.clear();
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s) => theme.fg('accent', s)));
    this.addChild(new Spacer(1));

    // Category tabs
    const categoryTabs = this.categories
      .map((cat) => {
        const isActive = cat.key === this.currentCategory;
        const prefix = isActive ? accent('▸ ') : '  ';
        const label = isActive ? accent(cat.label) : cat.label;
        return `${prefix}${label}`;
      })
      .join(dim('  '));
    this.addChild(new Text(categoryTabs, 0, 0));
    this.addChild(new Spacer(1));

    // Settings list
    if (this.filteredItems.length === 0) {
      this.addChild(new Text(dim('  No settings in this category'), 0, 0));
    } else {
      for (let i = 0; i < this.filteredItems.length; i++) {
        const item = this.filteredItems[i];
        const isSelected = i === this.selectedIndex;
        const cursor = isSelected ? accent('› ') : '  ';

        let valueText = '';
        if (item.type === 'toggle') {
          valueText = item.value ? accent('ON') : dim('OFF');
        } else if (item.type === 'select') {
          valueText = accent(String(item.value));
        } else if (item.type === 'info' && item.value !== undefined) {
          valueText = accent(String(item.value));
        }

        const label = isSelected ? accent(item.label) : item.label;
        const desc = dim(item.description);
        const line = `${cursor}${label} ${valueText ? ` ${valueText}` : ''} ${desc}`;
        this.addChild(new Text(line, 0, 0));
      }
    }

    this.addChild(new Spacer(1));
    this.addChild(
      new Text(
        dim(
          `${keyHint('tui.input.tab', 'category')} · ${keyHint('tui.select.up', 'navigate')} · ${keyHint('tui.select.confirm', 'toggle/edit')} · ${keyHint('tui.select.cancel', 'back')}`,
        ),
        0,
        0,
      ),
    );
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s) => theme.fg('accent', s)));
  }

  handleInput(data: string): void {
    if (matchesKey(data, 'tab')) {
      // Cycle categories
      const currentIdx = this.categories.findIndex((c) => c.key === this.currentCategory);
      const nextIdx = (currentIdx + 1) % this.categories.length;
      this.currentCategory = this.categories[nextIdx].key;
      this.filterItems();
      this.rebuild();
      this.tui.requestRender();
      return;
    }

    if (matchesKey(data, 'shift+tab')) {
      // Cycle categories backward
      const currentIdx = this.categories.findIndex((c) => c.key === this.currentCategory);
      const prevIdx = (currentIdx - 1 + this.categories.length) % this.categories.length;
      this.currentCategory = this.categories[prevIdx].key;
      this.filterItems();
      this.rebuild();
      this.tui.requestRender();
      return;
    }

    if (matchesKey(data, 'up')) {
      this.selectedIndex = Math.max(0, this.selectedIndex - 1);
      this.rebuild();
      this.tui.requestRender();
      return;
    }

    if (matchesKey(data, 'down')) {
      this.selectedIndex = Math.min(this.filteredItems.length - 1, this.selectedIndex + 1);
      this.rebuild();
      this.tui.requestRender();
      return;
    }

    if (matchesKey(data, 'enter')) {
      const item = this.filteredItems[this.selectedIndex];
      if (!item) return;

      // The launcher may own an item entirely (opening the real theme picker
      // instead of cycling the placeholder options here).
      if (this.onActivate?.(item.key) === true) return;

      if (item.type === 'toggle') {
        item.value = !item.value;
        item.onChange?.(item.value);
        this.onToggle?.(item.key, Boolean(item.value));
        this.rebuild();
        this.tui.requestRender();
      } else if (item.type === 'select' && item.options) {
        const currentIdx = item.options.findIndex((o) => o.value === item.value);
        const nextIdx = (currentIdx + 1) % item.options.length;
        item.value = item.options[nextIdx].value;
        item.onChange?.(item.value);
        this.onSelect?.(item.key, String(item.value));
        this.rebuild();
        this.tui.requestRender();
      } else if (item.type === 'info') {
        if (item.key === 'keybindings') {
          void this.openKeybindingsConfig();
        } else if (item.key === 'github') {
          void this.openGitHub();
        }
      }
      return;
    }

    if (matchesKey(data, 'escape')) {
      this.onCancel?.();
      return;
    }
  }

  private async openKeybindingsConfig(): Promise<void> {
    const { default: open } = await import('open');
    const configPath = keybindingsConfigPath();
    await open(configPath);
  }

  private async openGitHub(): Promise<void> {
    const { default: open } = await import('open');
    await open('https://github.com/cotapelu/lazydsh');
  }
}
