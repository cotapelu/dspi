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
        description: 'Default model for new sessions (empty = provider default)',
        category: 'model',
        type: 'text',
        value: options.defaultModel ?? '',
      },
      {
        key: 'thinkingLevel',
        label: 'Default thinking level',
        description: 'Default reasoning effort for models that support it',
        category: 'model',
        type: 'select',
        value: options.thinkingLevel ?? 'high',
        options: [
          { value: 'off', label: 'off' },
          { value: 'low', label: 'low' },
          { value: 'medium', label: 'medium' },
          { value: 'high', label: 'high' },
        ],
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
        description: 'Allow /skill commands to be invoked',
        category: 'skills',
        type: 'toggle',
        value: options.enableSkillCommands ?? true,
      },

      // ── Steering/FollowUp ──
      {
        key: 'steeringMode',
        label: 'Steering mode',
        description: 'How to handle steering messages during a turn',
        category: 'steering',
        type: 'select',
        value: options.steeringMode ?? 'auto',
        options: [
          { value: 'manual', label: 'Manual' },
          { value: 'auto', label: 'Auto' },
        ],
      },
      {
        key: 'followUpMode',
        label: 'Follow-up mode',
        description: 'How to handle follow-up messages after a turn',
        category: 'steering',
        type: 'select',
        value: options.followUpMode ?? 'auto',
        options: [
          { value: 'manual', label: 'Manual' },
          { value: 'auto', label: 'Auto' },
        ],
      },

      // ── Transport ──
      {
        key: 'transport',
        label: 'Transport',
        description: 'Network transport mode',
        category: 'transport',
        type: 'select',
        value: options.transport ?? 'auto',
        options: [
          { value: 'auto', label: 'Auto' },
          { value: 'http', label: 'HTTP' },
          { value: 'websocket', label: 'WebSocket' },
        ],
      },
      {
        key: 'sessionShareDestination',
        label: 'Session share destination',
        description: 'Where to upload session share links',
        category: 'transport',
        type: 'select',
        value: options.sessionShareDestination ?? 'auto',
        options: [
          { value: 'auto', label: 'Auto' },
          { value: 'gist', label: 'Gist' },
          { value: 'file', label: 'File' },
        ],
      },
      {
        key: 'httpIdleTimeoutMs',
        label: 'HTTP idle timeout (ms)',
        description: 'Timeout for idle HTTP connections',
        category: 'transport',
        type: 'text',
        value: options.httpIdleTimeoutMs ?? 30000,
      },
      {
        key: 'cacheWarmingMode',
        label: 'Cache warming mode',
        description: 'Pre-warm cache for faster responses',
        category: 'transport',
        type: 'select',
        value: options.cacheWarmingMode ?? 'auto',
        options: [
          { value: 'auto', label: 'Auto' },
          { value: 'off', label: 'Off' },
          { value: 'aggressive', label: 'Aggressive' },
        ],
      },

      // ── Thinking ──
      {
        key: 'thinkingLevel',
        label: 'Thinking level',
        description: 'Default reasoning effort for models that support it',
        category: 'thinking',
        type: 'select',
        value: options.thinkingLevel ?? 'high',
        options: [
          { value: 'off', label: 'off' },
          { value: 'low', label: 'low' },
          { value: 'medium', label: 'medium' },
          { value: 'high', label: 'high' },
        ],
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
        description: 'Collapse changelog entries by default on startup',
        category: 'changelog',
        type: 'toggle',
        value: options.collapseChangelog ?? false,
      },

      // ── Editor ──
      {
        key: 'doubleEscapeAction',
        label: 'Double escape action',
        description: 'Action when pressing Escape twice',
        category: 'editor',
        type: 'select',
        value: options.doubleEscapeAction ?? 'exit',
        options: [
          { value: 'exit', label: 'Exit' },
          { value: 'clear', label: 'Clear editor' },
          { value: 'none', label: 'None' },
        ],
      },
      {
        key: 'treeFilterMode',
        label: 'Tree filter mode',
        description: 'Default filter mode for session tree',
        category: 'editor',
        type: 'select',
        value: options.treeFilterMode ?? 'default',
        options: [
          { value: 'default', label: 'Default' },
          { value: 'user-only', label: 'User only' },
          { value: 'no-tools', label: 'No tools' },
          { value: 'labeled-only', label: 'Labeled only' },
          { value: 'all', label: 'All' },
        ],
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
        description: 'Default trust decision for new projects',
        category: 'editor',
        type: 'select',
        value: options.defaultProjectTrust ?? 'ask',
        options: [
          { value: 'ask', label: 'Ask each time' },
          { value: 'trust', label: 'Trust by default' },
          { value: 'untrust', label: 'Untrust by default' },
        ],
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
        description: 'Vertical padding around output blocks',
        category: 'editor',
        type: 'text',
        value: options.outputPad ?? 1,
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
        description: 'Clear transcript when terminal shrinks',
        category: 'terminal',
        type: 'toggle',
        value: options.clearOnShrink ?? false,
      },
      {
        key: 'showTerminalProgress',
        label: 'Show terminal progress',
        description: 'Show progress indicators in terminal title',
        category: 'terminal',
        type: 'toggle',
        value: options.showTerminalProgress ?? true,
      },
      {
        key: 'tuiMode',
        label: 'TUI mode',
        description: 'Terminal UI mode',
        category: 'terminal',
        type: 'select',
        value: options.tuiMode ?? 'fullscreen',
        options: [
          { value: 'fullscreen', label: 'Fullscreen' },
          { value: 'inline', label: 'Inline' },
        ],
      },
      {
        key: 'fullscreenExitOutput',
        label: 'Fullscreen exit output',
        description: 'What to show on fullscreen exit',
        category: 'terminal',
        type: 'select',
        value: options.fullscreenExitOutput ?? 'auto',
        options: [
          { value: 'auto', label: 'Auto' },
          { value: 'none', label: 'None' },
          { value: 'last', label: 'Last output' },
        ],
      },
      {
        key: 'fullscreenScrollbar',
        label: 'Fullscreen scrollbar',
        description: 'Scrollbar mode in fullscreen',
        category: 'terminal',
        type: 'select',
        value: options.fullscreenScrollbar ?? 'auto',
        options: [
          { value: 'auto', label: 'Auto' },
          { value: 'always', label: 'Always' },
          { value: 'never', label: 'Never' },
        ],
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
