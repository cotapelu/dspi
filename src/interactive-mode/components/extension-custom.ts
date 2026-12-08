import { type Component, Container } from '@earendil-works/pi-tui';

/**
 * Extension Custom Component
 *
 * Lets an extension render an arbitrary component — inlined in the widget area
 * or as an overlay panel. Ported from pi-coding-agent's `extension-custom.js`.
 *
 * The two old defects here are worth naming, because both were silent:
 *
 * 1. `createOverlayCustom` returned `handle: undefined as unknown as
 *    OverlayHandle` — a fabricated handle, so a caller that stored it and
 *    later called `dismiss()` on it crashed or did nothing.
 * 2. The `close` handed to the factory was a local stub that only re-rendered.
 *    An extension had no way to end its own overlay, and the promise returned
 *    by `ExtensionUIContext.custom` never resolved.
 *
 * The caller now owns both: it supplies a real `close` (which resolves the
 * promise and dismisses the panel through the extension dialog stack), and it
 * obtains a genuine handle from the overlay stack it already maintains.
 */

export interface ExtensionCustomOptions {
  /** Whether to show as an overlay (modal) or inline. */
  overlay?: boolean;
  /** Overlay options if using overlay mode. */
  overlayOptions?:
    | import('@earendil-works/pi-tui').OverlayOptions
    | (() => import('@earendil-works/pi-tui').OverlayOptions);
  /** Whether the dialog should block input to the rest of the UI. */
  blocked?: boolean;
}

/** Side of the TUI a factory is allowed to drive. */
export interface ExtensionCustomUi {
  stop: () => void;
  start: () => void;
  requestRender: (force?: boolean) => void;
}

/**
 * Factory function for creating custom components.
 * The factory receives the UI, theme, keybindings (with just matches), and a close function.
 */
export type ExtensionCustomFactory = (
  ui: ExtensionCustomUi,
  theme: import('../theme/theme.ts').ThemeController,
  keybindings: { matches: (data: string, key: string) => boolean },
  close: (result: unknown) => void,
) => Component;

/**
 * Component that renders a custom extension component.
 * This is typically used via the extension UI context's `custom()` method.
 */
export class ExtensionCustomComponent extends Container {
  private factory: ExtensionCustomFactory;
  private options: ExtensionCustomOptions;
  private ui: ExtensionCustomUi;
  private theme: import('../theme/theme.ts').ThemeController;
  private keybindings: { matches: (data: string, key: string) => boolean };
  private close: (result: unknown) => void;
  private childComponent: Component | undefined;

  constructor(
    factory: ExtensionCustomFactory,
    ui: ExtensionCustomUi,
    theme: import('../theme/theme.ts').ThemeController,
    keybindings: { matches: (data: string, key: string) => boolean },
    close: (result: unknown) => void,
    options?: ExtensionCustomOptions,
  ) {
    super();
    this.factory = factory;
    this.ui = ui;
    this.theme = theme;
    this.keybindings = keybindings;
    this.close = close;
    this.options = options ?? {};
    this.childComponent = this.factory(this.ui, this.theme, this.keybindings, this.close);
    this.addChild(this.childComponent);
  }

  handleInput(data: string): void {
    if (this.childComponent && typeof this.childComponent.handleInput === 'function') {
      this.childComponent.handleInput(data);
    }
  }

  getChildComponent(): Component | undefined {
    return this.childComponent;
  }
}

/**
 * Build a custom component for inline rendering (the widget area, not an
 * overlay). `close` disposes the inline component.
 */
export function createInlineCustom(
  factory: ExtensionCustomFactory,
  ui: ExtensionCustomUi,
  theme: import('../theme/theme.ts').ThemeController,
  keybindings: { matches: (data: string, key: string) => boolean },
  close: (result: unknown) => void,
): Component {
  return new ExtensionCustomComponent(factory, ui, theme, keybindings, close, { overlay: false });
}

/**
 * Build a custom component for overlay rendering. The caller shows it with its
 * own overlay stack, so this returns only the component; the handle is whatever
 * `showOverlay` hands back, never a stub.
 */
export function createOverlayCustom(
  factory: ExtensionCustomFactory,
  ui: ExtensionCustomUi,
  theme: import('../theme/theme.ts').ThemeController,
  keybindings: { matches: (data: string, key: string) => boolean },
  close: (result: unknown) => void,
  options: ExtensionCustomOptions = {},
): Component {
  return new ExtensionCustomComponent(factory, ui, theme, keybindings, close, {
    ...options,
    overlay: true,
  });
}
