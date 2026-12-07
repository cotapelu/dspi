import type {
  Component,
  OverlayHandle,
  OverlayOptions,
  TuiAltScreen,
} from '@earendil-works/pi-tui';
import type { Theme } from './theme/theme.ts';
import { addExtensionTerminalInputListener } from './extension-terminal-input.ts';

/**
 * Extension UI Context
 *
 * Provides extensions with a complete API to interact with the UI.
 * This is the main interface that extensions receive when they run.
 * Ported from pi-coding-agent's `extension-ui-context.js`.
 */

export interface ExtensionUIContext {
  /** Select from a list of options. */
  select: (
    title: string,
    options: { id: string; label: string; description?: string; action?: () => void }[],
    opts?: {
      onToggleToolsExpanded?: () => void;
      timeout?: number;
    },
  ) => Promise<string | undefined>;

  /** Show a confirmation dialog. */
  confirm: (title: string, message: string, opts?: { timeout?: number }) => Promise<boolean>;

  /** Show a text input dialog. */
  input: (
    title: string,
    placeholder: string,
    opts?: { initialValue?: string; timeout?: number },
  ) => Promise<string | undefined>;

  /** Show a notification message. */
  notify: (message: string, type?: 'info' | 'warning' | 'error') => void;

  /** Register a terminal input handler. */
  onTerminalInput: (handler: (data: string) => boolean) => () => void;

  /** Set a status message in the footer. */
  setStatus: (key: string, text: string) => void;

  /** Set the working message. */
  setWorkingMessage: (message: string) => void;

  /** Show/hide the working indicator. */
  setWorkingVisible: (visible: boolean) => void;

  /** Set working indicator with options. */
  setWorkingIndicator: (options: { message: string; style?: 'spinner' | 'dots' | 'bar' }) => void;

  /** Set hidden thinking label. */
  setHiddenThinkingLabel: (label: string) => void;

  /** Set a widget. */
  setWidget: (
    key: string,
    content: Component | string[],
    options?: { placement: 'aboveEditor' | 'belowEditor' },
  ) => void;

  /** Set the footer factory. */
  setFooter: (factory: () => Component) => void;

  /** Set the header factory. */
  setHeader: (factory: () => Component) => void;

  /** Set the window title. */
  setTitle: (title: string) => void;

  /** Show a custom component. */
  custom: (
    factory: (
      ui: { stop: () => void; start: () => void; requestRender: (force?: boolean) => void },
      theme: import('./theme/theme.ts').ThemeController,
      keybindings: { matches: (data: string, key: string) => boolean },
      close: (result: unknown) => void,
    ) => Component,
    options?: {
      overlay?: boolean;
      overlayOptions?: OverlayOptions | (() => OverlayOptions);
      blocked?: boolean;
      onHandle?: (handle: OverlayHandle) => void;
    },
  ) => Promise<unknown>;

  /** Paste text into the editor. */
  pasteToEditor: (text: string) => void;

  /** Set editor text. */
  setEditorText: (text: string) => void;

  /** Get editor text. */
  getEditorText: () => string;

  /** Show an editor dialog. */
  editor: (title: string, prefill: string) => Promise<string | undefined>;

  /** Add an autocomplete provider. */
  addAutocompleteProvider: (
    factory: (prefix: string) => Promise<{ value: string; label: string; description?: string }[]>,
  ) => void;

  /** Set editor component factory. */
  setEditorComponent: (factory: () => Component) => void;

  /** Get editor component factory. */
  getEditorComponent: () => (() => Component) | undefined;

  /** Get theme controller. */
  get theme(): import('./theme/theme.ts').ThemeController;

  /** Get all available themes. */
  getAllThemes: () => { name: string; path: string }[];

  /** Get a theme by name. */
  getTheme: (name: string) => Theme | undefined;

  /** Set the current theme. */
  setTheme: (themeOrName: Theme | string) => { success: boolean; error?: string };

  /** Get whether tools are expanded. */
  getToolsExpanded: () => boolean;

  /** Set whether tools are expanded. */
  setToolsExpanded: (expanded: boolean) => void;
}

/**
 * Create an ExtensionUIContext from the main UI context.
 */
export function createExtensionUIContext(ctx: {
  tui: TuiAltScreen;
  themeController: import('./theme/theme.ts').ThemeController;
  keybindings: import('./keybindings.ts').KeybindingsManager;
  showPanel: (panel: Component) => void;
  dismissPanel: (clearAll?: boolean) => void;
  panelHeight: () => number;
  add: (
    label: string,
    text?: unknown,
    stop?: 'aborted' | 'length' | 'error',
    reasoning?: string,
  ) => void;
  runBusy: (action: () => Promise<unknown>, label?: string) => Promise<void>;
  editor: import('./presentation.ts').PromptEditor;
  extensionWidgetRegistry: import('./extension-widgets.ts').ExtensionWidgetRegistry;
  footerContainer: import('@earendil-works/pi-tui').Container;
  header: import('./components/header.ts').HeaderComponent;
  programStatus: import('./program-status.ts').ProgramStatusReporter;
  getAllThemes: () => { name: string; path: string }[];
  getTheme: (name: string) => Theme | undefined;
  setTheme: (themeOrName: Theme | string) => { success: boolean; error?: string };
  getToolsExpanded: () => boolean;
  setToolsExpanded: (expanded: boolean) => void;
}): ExtensionUIContext {
  return {
    select: async (title, options, opts) => {
      const { ExtensionSelectorComponent } = await import('./components/extension-selector.ts');
      return new Promise((resolve) => {
        const selector = new ExtensionSelectorComponent(
          title,
          options.map((o) => o.label),
          (value) => resolve(value),
          () => resolve(undefined),
          {
            tui: ctx.tui,
            description: options[0]?.description,
            timeout: opts?.timeout,
            onToggleToolsExpanded: opts?.onToggleToolsExpanded,
          },
        );
        ctx.showPanel(selector);
      });
    },

    confirm: async (title, message, opts) => {
      const { ExtensionConfirmComponent } = await import('./components/extension-confirm.ts');
      return new Promise((resolve) => {
        const confirm = new ExtensionConfirmComponent(
          title,
          message,
          () => resolve(true),
          () => resolve(false),
          { tui: ctx.tui, timeout: opts?.timeout },
        );
        ctx.showPanel(confirm);
      });
    },

    input: async (title, placeholder, opts) => {
      const { ExtensionInputComponent } = await import('./components/extension-input.ts');
      return new Promise((resolve) => {
        const input = new ExtensionInputComponent(
          title,
          placeholder,
          (value) => resolve(value),
          () => resolve(undefined),
          { tui: ctx.tui, initialValue: opts?.initialValue, timeout: opts?.timeout },
        );
        ctx.showPanel(input);
      });
    },

    notify: (message, type) => {
      const label = type === 'error' ? 'Error' : type === 'warning' ? 'Warning' : 'Info';
      ctx.add(label, message);
      ctx.tui.requestRender();
    },

    onTerminalInput: (handler) => {
      return addExtensionTerminalInputListener(handler);
    },

    setStatus: (_key, _text) => {
      // Implementation depends on footer status row
      ctx.tui.requestRender();
    },

    setWorkingMessage: (_message) => {
      // Implementation
      ctx.tui.requestRender();
    },

    setWorkingVisible: (_visible) => {
      // Implementation
      ctx.tui.requestRender();
    },

    setWorkingIndicator: (_options) => {
      // Implementation
      ctx.tui.requestRender();
    },

    setHiddenThinkingLabel: (_label) => {
      // Implementation
    },

    setWidget: (key, content, options) => {
      ctx.extensionWidgetRegistry.setExtensionWidget(key, content, options);
      ctx.tui.requestRender();
    },

    setFooter: (_factory) => {
      // Implementation
    },

    setHeader: (_factory) => {
      // Implementation
    },

    setTitle: (_title) => {
      // Implementation
    },

    custom: async (factory, options) => {
      const { createInlineCustom, createOverlayCustom } =
        await import('./components/extension-custom.ts');
      return new Promise((resolve) => {
        const _close = (result: unknown) => {
          resolve(result);
        };

        if (options?.overlay) {
          const { component } = createOverlayCustom(
            factory,
            {
              stop: () => ctx.tui.stop(),
              start: () => ctx.tui.start(),
              requestRender: (force?: boolean) => ctx.tui.requestRender(force),
            },
            ctx.themeController,
            { matches: (data: string, key: string) => ctx.keybindings.matches(data, key as any) },
            options,
          );
          ctx.showPanel(component);
        } else {
          const component = createInlineCustom(
            factory,
            {
              stop: () => ctx.tui.stop(),
              start: () => ctx.tui.start(),
              requestRender: (force?: boolean) => ctx.tui.requestRender(force),
            },
            ctx.themeController,
            { matches: (data: string, key: string) => ctx.keybindings.matches(data, key as any) },
          );
          ctx.showPanel(component);
        }
      });
    },

    pasteToEditor: (text) => {
      ctx.editor.setText(ctx.editor.getText() + text);
    },

    setEditorText: (text) => {
      ctx.editor.setText(text);
    },

    getEditorText: () => {
      return ctx.editor.getText();
    },

    editor: async (title, prefill) => {
      const { ExtensionEditorComponent } = await import('./components/extension-editor.ts');
      return new Promise((resolve) => {
        const editor = new ExtensionEditorComponent(
          {
            stop: () => ctx.tui.stop(),
            start: () => ctx.tui.start(),
            requestRender: (force?: boolean) => ctx.tui.requestRender(force),
          },
          { matches: (data: string, key: string) => ctx.keybindings.matches(data, key as any) },
          title,
          prefill,
          (text) => resolve(text),
          () => resolve(undefined),
        );
        ctx.showPanel(editor);
      });
    },

    addAutocompleteProvider: (_factory) => {
      // Implementation
    },

    setEditorComponent: (_factory) => {
      // Implementation
    },

    getEditorComponent: () => {
      return undefined;
    },

    get theme() {
      return ctx.themeController;
    },

    getAllThemes: () => ctx.getAllThemes(),

    getTheme: (name) => ctx.getTheme(name),

    setTheme: (themeOrName) => ctx.setTheme(themeOrName),

    getToolsExpanded: () => ctx.getToolsExpanded(),

    setToolsExpanded: (expanded) => ctx.setToolsExpanded(expanded),
  };
}
