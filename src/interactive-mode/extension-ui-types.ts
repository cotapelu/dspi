/**
 * Extension UI Context type definitions, split out of `extension-ui-context.ts`
 * to keep that module under the file-size limit.
 */

import type { Component, OverlayHandle, OverlayOptions } from '@earendil-works/pi-tui';
import type { Theme, ThemeController } from './theme/theme.ts';
import type { ExtensionDialogStack } from './extension-dialog-stack.ts';

export interface ExtensionUIContext {
  /** Select from a list of options. */
  select: (
    title: string,
    options: { id: string; label: string; description?: string; action?: () => void }[],
    opts?: {
      onToggleToolsExpanded?: () => void;
      timeout?: number;
    }
  ) => Promise<string | undefined>;

  /** Show a confirmation dialog. */
  confirm: (title: string, message: string, opts?: { timeout?: number }) => Promise<boolean>;

  /** Show a text input dialog. */
  input: (
    title: string,
    placeholder: string,
    opts?: { initialValue?: string; timeout?: number }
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
    options?: { placement: 'aboveEditor' | 'belowEditor' }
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
      close: (result: unknown) => void
    ) => Component,
    options?: {
      overlay?: boolean;
      overlayOptions?: OverlayOptions | (() => OverlayOptions);
      blocked?: boolean;
      onHandle?: (handle: OverlayHandle) => void;
    }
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
    factory: (prefix: string) => Promise<{ value: string; label: string; description?: string }[]>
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
