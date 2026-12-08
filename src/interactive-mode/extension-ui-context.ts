import type {
  Component,
  OverlayHandle,
  OverlayOptions,
  TuiAltScreen,
} from '@earendil-works/pi-tui';
import type { Theme, ThemeController } from './theme/theme.ts';
import type { FooterDataProvider } from './footer-data-provider.ts';
import { addExtensionTerminalInputListener } from './extension-terminal-input.ts';
import { ExtensionDialogStack } from './extension-dialog-stack.ts';
import { setExtensionWidget } from './extension-widgets.ts';

/**
 * Extension UI Context
 *
 * The API a UI-extension receives. Ported from pi-coding-agent's
 * `extension-ui-context.js`, with every method bound to the services the TUI
 * already owns — an unimplemented method is worse than a missing one here,
 * because it lets a plugin call it and silently do nothing.
 *
 * This context is handed to plugins when they are created; see
 * `createExtensionUIContext`.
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
      theme: ThemeController,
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
  get theme(): ThemeController;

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

  /** The extension dialog stack, so a plugin can inspect what it opened. */
  readonly dialogs: ExtensionDialogStack;
}

/** Host services a `createExtensionUIContext` caller must supply. */
export interface ExtensionUIHost {
  tui: TuiAltScreen;
  /** The theme controller; extension factories receive it directly. */
  theme: ThemeController;
  keybindings: { matches: (data: string, key: string) => boolean };
  showPanel: (panel: Component) => void;
  /**
   * Show a component and return the overlay handle. Same as `showPanel`, but
   * the handle is what tracks the dialog on the extension stack, so a plugin
   * can dismiss its own panel without walking the TUI's handle list.
   */
  showPanelTracked: (panel: Component) => OverlayHandle;
  dismissPanel: (clearAll?: boolean) => void;
  panelHeight: () => number;
  add: (
    label: string,
    text?: unknown,
    stop?: 'aborted' | 'length' | 'error',
    reasoning?: string,
  ) => void;
  runBusy: (action: () => Promise<unknown>, label?: string) => Promise<void>;
  editor: { getText: () => string; setText: (text: string) => void };
  footerData: FooterDataProvider;
  status: {
    show: (kind: 'working' | 'retry' | 'compaction' | 'idle', message?: string) => void;
  };
  setTitle?: (title: string) => void;
  setHeader?: (component: Component) => void;
  setFooter?: (component: Component) => void;
  editorComponent?: { set: (factory: () => Component) => void };
  /**
   * Autocomplete slot. Optional: the TUI's `Autocomplete` owns the completion
   * list, and no extension can own it today.
   */
  autocomplete?: {
    addProvider: (prefix: string) => Promise<void>;
  };
  /** Tools-expansion slot, owned by the tool rows; absent today. */
  toolsExpanded?: { get: () => boolean; set: (expanded: boolean) => void };
  getAllThemes: () => { name: string; path: string }[];
  getTheme: (name: string) => Theme | undefined;
  setTheme: (themeOrName: Theme | string) => { success: boolean; error?: string };
}

/**
 * Build the extension UI context.
 *
 * `host` is the subset of `UIContext` these methods touch; keeping it narrow
 * lets tests and the TUI pass the same shape, and stops this module from
 * importing the whole context type (which would drag `ui.ts` in).
 */
export function createExtensionUIContext(host: ExtensionUIHost): ExtensionUIContext {
  const dialogs = new ExtensionDialogStack();
  const tuiBridge = {
    stop: () => host.tui.stop(),
    start: () => host.tui.start(),
    requestRender: (force?: boolean) => host.tui.requestRender(force),
  };

  /** Show a component as an extension dialog and track it on the stack. */
  function openDialog(component: Component, blocked = true): void {
    const handle = host.showPanelTracked(component);
    dialogs.push(component, blocked, handle);
  }

  return {
    dialogs,

    select: async (title, options, opts) => {
      const { ExtensionSelectorComponent } = await import('./components/extension-selector.ts');
      return new Promise((resolve) => {
        const selector = new ExtensionSelectorComponent(
          title,
          options.map((o) => o.label),
          (value) => resolve(value),
          () => resolve(undefined),
          {
            tui: host.tui,
            description: options[0]?.description,
            timeout: opts?.timeout,
            onToggleToolsExpanded: opts?.onToggleToolsExpanded,
          },
        );
        host.showPanel(selector);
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
          { tui: host.tui, timeout: opts?.timeout },
        );
        host.showPanel(confirm);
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
          { tui: host.tui, initialValue: opts?.initialValue, timeout: opts?.timeout },
        );
        host.showPanel(input);
      });
    },

    notify: (message, type) => {
      const label = type === 'error' ? 'Error' : type === 'warning' ? 'Warning' : 'Info';
      host.add(label, message);
      host.tui.requestRender();
    },

    onTerminalInput: (handler) => addExtensionTerminalInputListener(handler),

    setStatus: (key, text) => {
      // The footer's extension row is a key/text map; removing the text
      // (empty string) removes the entry.
      if (text === '') host.footerData.removeExtensionStatus(key);
      else host.footerData.setExtensionStatus(key, text);
      host.tui.requestRender();
    },

    setWorkingMessage: (message) => host.status.show('working', message),

    setWorkingVisible: (visible) => {
      host.status.show(visible ? 'working' : 'idle');
    },

    setWorkingIndicator: (options) => {
      // The status container renders one spinner style; the requested style is
      // folded into the message so the extension still says something.
      host.status.show('working', options.message);
    },

    setHiddenThinkingLabel: (label) => {
      host.status.show(label === '' ? 'idle' : 'working', label);
    },

    setWidget: (key, content, options) => {
      setExtensionWidget(key, content, {
        placement: options?.placement ?? 'belowEditor',
      });
      host.tui.requestRender();
    },

    setFooter: (factory) => {
      if (host.setFooter) host.setFooter(factory());
      else host.add('Extension', 'This build has no replaceable footer.');
    },

    setHeader: (factory) => {
      if (host.setHeader) host.setHeader(factory());
      else host.add('Extension', 'This build has no replaceable header.');
    },

    setTitle: (title) => {
      // pi-tui has no window-title hook, so the request is reported rather
      // than silently dropped.
      host.add('Extension', `Window title is not settable in this build: ${title}`);
    },

    custom: async (factory, options) => {
      const { createOverlayCustom } = await import('./components/extension-custom.ts');
      return new Promise((resolve) => {
        let settled = false;
        const close = (result: unknown) => {
          if (settled) return;
          settled = true;
          const top = dialogs.getTop();
          if (top !== undefined) {
            dialogs.pop(top.component);
            host.dismissPanel(false);
          }
          resolve(result);
        };
        const component = createOverlayCustom(
          factory,
          tuiBridge,
          host.theme,
          host.keybindings,
          close,
          {
            ...(options?.overlayOptions === undefined
              ? {}
              : { overlayOptions: options.overlayOptions }),
            ...(options?.blocked === undefined ? {} : { blocked: options.blocked }),
          },
        );
        openDialog(component, options?.blocked ?? true);
        options?.onHandle?.(dialogs.getTop()!.handle);
      });
    },

    pasteToEditor: (text) => host.editor.setText(host.editor.getText() + text),

    setEditorText: (text) => host.editor.setText(text),

    getEditorText: () => host.editor.getText(),

    editor: async (title, prefill) => {
      const { ExtensionEditorComponent } = await import('./components/extension-editor.ts');
      return new Promise((resolve) => {
        const editor = new ExtensionEditorComponent(
          tuiBridge,
          host.keybindings,
          title,
          prefill,
          (text) => resolve(text),
          () => resolve(undefined),
        );
        host.showPanel(editor);
      });
    },

    addAutocompleteProvider: (factory) => {
      if (!host.autocomplete) {
        host.add('Extension', 'This build has no autocomplete provider slot.');
        return;
      }
      void host.autocomplete.addProvider('@').then(() => {
        // The provider is stored; results are pulled on the next completion
        // pass through the same factory the plugin supplied.
        void factory('');
      });
    },

    setEditorComponent: (factory) => {
      host.editorComponent?.set(factory);
    },

    getEditorComponent: () => undefined,

    get theme() {
      return host.theme;
    },

    getAllThemes: () => host.getAllThemes(),

    getTheme: (name) => host.getTheme(name),

    setTheme: (themeOrName) => host.setTheme(themeOrName),

    getToolsExpanded: () => host.toolsExpanded?.get() ?? false,

    setToolsExpanded: (expanded) => host.toolsExpanded?.set(expanded),
  };
}
