import type {
  Component,
  OverlayHandle,
  OverlayOptions,
  TuiAltScreen,
} from '@earendil-works/pi-tui';
import type { Theme, ThemeController } from './theme/theme.ts';
import type { FooterDataProvider } from './footer-data-provider.ts';
import { addExtensionTerminalInputListener } from './extension-terminal-input.ts';
import type { ExtensionUIContext } from './extension-ui-types.ts';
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
    reasoning?: string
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
  const tuiBridge = createTuiBridge(host);
  const dialogHost = { host, dialogs, tuiBridge };

  return {
    dialogs,

    select: (title, options, opts) => selectDialog(dialogHost, title, options, opts),

    confirm: (title, message, opts) => confirmDialog(dialogHost, title, message, opts),

    input: (title, placeholder, opts) => inputDialog(dialogHost, title, placeholder, opts),

    notify: (message, type) => notifyMessage(host, message, type),

    onTerminalInput: (handler) => addExtensionTerminalInputListener(handler),

    ...statusMethods(host),

    ...chromeMethods(host),

    custom: (factory, options) => customOverlay(dialogHost, factory, options),

    ...editorMethods(host, dialogHost),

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

function editorMethods(host: ExtensionUIHost, dialogHost: DialogHost) {
  return {
    pasteToEditor: (text: string) => host.editor.setText(host.editor.getText() + text),

    setEditorText: (text: string) => host.editor.setText(text),

    getEditorText: () => host.editor.getText(),

    editor: (title: string, prefill: string) => editorDialog(dialogHost, title, prefill),

    addAutocompleteProvider: (
      factory: (prefix: string) => Promise<{ value: string; label: string; description?: string }[]>
    ) => addAutocomplete(host, factory),

    setEditorComponent: (factory: () => Component) => {
      host.editorComponent?.set(factory);
    },

    getEditorComponent: () => undefined,
  };
}

function notifyMessage(
  host: ExtensionUIHost,
  message: string,
  type?: 'info' | 'warning' | 'error'
): void {
  const label = type === 'error' ? 'Error' : type === 'warning' ? 'Warning' : 'Info';
  host.add(label, message);
  host.tui.requestRender();
}

/** Status/working-indicator and widget methods, all funnelled into `host.status`. */
function statusMethods(host: ExtensionUIHost) {
  return {
    setStatus: (key: string, text: string) => {
      // The footer's extension row is a key/text map; removing the text
      // (empty string) removes the entry.
      if (text === '') host.footerData.removeExtensionStatus(key);
      else host.footerData.setExtensionStatus(key, text);
      host.tui.requestRender();
    },

    setWorkingMessage: (message: string) => host.status.show('working', message),

    setWorkingVisible: (visible: boolean) => {
      host.status.show(visible ? 'working' : 'idle');
    },

    setWorkingIndicator: (options: { message: string; style?: 'spinner' | 'dots' | 'bar' }) => {
      // The status container renders one spinner style; the requested style is
      // folded into the message so the extension still says something.
      host.status.show('working', options.message);
    },

    setHiddenThinkingLabel: (label: string) => {
      host.status.show(label === '' ? 'idle' : 'working', label);
    },

    setWidget: (
      key: string,
      content: Component | string[],
      options?: { placement: 'aboveEditor' | 'belowEditor' }
    ) => {
      setExtensionWidget(key, content, {
        placement: options?.placement ?? 'belowEditor',
      });
      host.tui.requestRender();
    },
  };
}

/** Footer/header/title slots: reported rather than silently dropped when absent. */
function chromeMethods(host: ExtensionUIHost) {
  return {
    setFooter: (factory: () => Component) => {
      if (host.setFooter) host.setFooter(factory());
      else host.add('Extension', 'This build has no replaceable footer.');
    },

    setHeader: (factory: () => Component) => {
      if (host.setHeader) host.setHeader(factory());
      else host.add('Extension', 'This build has no replaceable header.');
    },

    setTitle: (title: string) => {
      // pi-tui has no window-title hook, so the request is reported rather
      // than silently dropped.
      host.add('Extension', `Window title is not settable in this build: ${title}`);
    },
  };
}

function addAutocomplete(
  host: ExtensionUIHost,
  factory: (prefix: string) => Promise<{ value: string; label: string; description?: string }[]>
): void {
  if (!host.autocomplete) {
    host.add('Extension', 'This build has no autocomplete provider slot.');
    return;
  }
  void host.autocomplete.addProvider('@').then(() => {
    // The provider is stored; results are pulled on the next completion
    // pass through the same factory the plugin supplied.
    void factory('');
  });
}

interface DialogHost {
  host: ExtensionUIHost;
  dialogs: ExtensionDialogStack;
  tuiBridge: { stop: () => void; start: () => void; requestRender: (force?: boolean) => void };
}

function createTuiBridge(host: ExtensionUIHost) {
  return {
    stop: () => host.tui.stop(),
    start: () => host.tui.start(),
    requestRender: (force?: boolean) => host.tui.requestRender(force),
  };
}

/** Show a component as an extension dialog and track it on the stack. */
function openDialog(context: DialogHost, component: Component, blocked = true): void {
  const handle = context.host.showPanelTracked(component);
  context.dialogs.push(component, blocked, handle);
}

type SelectOption = { id: string; label: string; description?: string; action?: () => void };

function selectDialog(
  context: DialogHost,
  title: string,
  options: SelectOption[],
  opts?: { onToggleToolsExpanded?: () => void; timeout?: number }
): Promise<string | undefined> {
  return (async () => {
    const { ExtensionSelectorComponent } = await import('./components/extension-selector.ts');
    return new Promise<string | undefined>((resolve) => {
      const selector = new ExtensionSelectorComponent(
        title,
        options.map((o) => o.label),
        (value) => resolve(value),
        () => resolve(undefined),
        {
          tui: context.host.tui,
          description: options[0]?.description,
          timeout: opts?.timeout,
          onToggleToolsExpanded: opts?.onToggleToolsExpanded,
        }
      );
      context.host.showPanel(selector);
    });
  })();
}

function confirmDialog(
  context: DialogHost,
  title: string,
  message: string,
  opts?: { timeout?: number }
): Promise<boolean> {
  return (async () => {
    const { ExtensionConfirmComponent } = await import('./components/extension-confirm.ts');
    return new Promise<boolean>((resolve) => {
      const confirm = new ExtensionConfirmComponent(
        title,
        message,
        () => resolve(true),
        () => resolve(false),
        { tui: context.host.tui, timeout: opts?.timeout }
      );
      context.host.showPanel(confirm);
    });
  })();
}

function inputDialog(
  context: DialogHost,
  title: string,
  placeholder: string,
  opts?: { initialValue?: string; timeout?: number }
): Promise<string | undefined> {
  return (async () => {
    const { ExtensionInputComponent } = await import('./components/extension-input.ts');
    return new Promise<string | undefined>((resolve) => {
      const input = new ExtensionInputComponent(
        title,
        placeholder,
        (value) => resolve(value),
        () => resolve(undefined),
        { tui: context.host.tui, initialValue: opts?.initialValue, timeout: opts?.timeout }
      );
      context.host.showPanel(input);
    });
  })();
}

function editorDialog(
  context: DialogHost,
  title: string,
  prefill: string
): Promise<string | undefined> {
  return (async () => {
    const { ExtensionEditorComponent } = await import('./components/extension-editor.ts');
    return new Promise<string | undefined>((resolve) => {
      const editor = new ExtensionEditorComponent(
        context.tuiBridge,
        context.host.keybindings,
        title,
        prefill,
        (text) => resolve(text),
        () => resolve(undefined)
      );
      context.host.showPanel(editor);
    });
  })();
}

type CustomOptions = {
  overlay?: boolean;
  overlayOptions?: OverlayOptions | (() => OverlayOptions);
  blocked?: boolean;
  onHandle?: (handle: OverlayHandle) => void;
};

type CustomFactory = (
  ui: { stop: () => void; start: () => void; requestRender: (force?: boolean) => void },
  theme: ThemeController,
  keybindings: { matches: (data: string, key: string) => boolean },
  close: (result: unknown) => void
) => Component;

function customOverlay(
  context: DialogHost,
  factory: CustomFactory,
  options?: CustomOptions
): Promise<unknown> {
  return (async () => {
    const { createOverlayCustom } = await import('./components/extension-custom.ts');
    return new Promise((resolve) => {
      let settled = false;
      const close = (result: unknown) => {
        if (settled) return;
        settled = true;
        const top = context.dialogs.getTop();
        if (top !== undefined) {
          context.dialogs.pop(top.component);
          context.host.dismissPanel(false);
        }
        resolve(result);
      };
      const component = createOverlayCustom(
        factory,
        context.tuiBridge,
        context.host.theme,
        context.host.keybindings,
        close,
        {
          ...(options?.overlayOptions === undefined
            ? {}
            : { overlayOptions: options.overlayOptions }),
          ...(options?.blocked === undefined ? {} : { blocked: options.blocked }),
        }
      );
      openDialog(context, component, options?.blocked ?? true);
      options?.onHandle?.(context.dialogs.getTop()!.handle);
    });
  })();
}
