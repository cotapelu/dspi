import type { Component, OverlayHandle, OverlayOptions } from '@earendil-works/pi-tui';

/**
 * Extension Custom Component
 *
 * Allows extensions to render arbitrary custom components, either as
 * overlays or inline within the extension widget area.
 * Ported from pi-coding-agent's `extension-custom.js`.
 */

export interface ExtensionCustomOptions {
  /** Whether to show as an overlay (modal) or inline. */
  overlay?: boolean;
  /** Overlay options if using overlay mode. */
  overlayOptions?: OverlayOptions | (() => OverlayOptions);
  /** Whether the dialog should block input to the rest of the UI. */
  blocked?: boolean;
  /** Callback when the overlay handle is created. */
  onHandle?: (handle: OverlayHandle) => void;
}

/**
 * Factory function type for creating custom components.
 * The factory receives the UI, theme, keybindings (with just matches), and a close function.
 */
export type ExtensionCustomFactory = (
  ui: { stop: () => void; start: () => void; requestRender: (force?: boolean) => void },
  theme: import('../theme/theme.ts').ThemeController,
  keybindings: { matches: (data: string, key: string) => boolean },
  close: (result: unknown) => void,
) => Component;

export interface ExtensionCustomProps {
  /** The component factory function. */
  factory: ExtensionCustomFactory;
  /** Options for the custom component. */
  options?: ExtensionCustomOptions;
}

/**
 * Component that renders a custom extension component.
 * This is typically used via the extension UI context's `custom()` method.
 */
export class ExtensionCustomComponent extends (await import('@earendil-works/pi-tui')).Container {
  private factory: ExtensionCustomFactory;
  private options: ExtensionCustomOptions;
  private ui: { stop: () => void; start: () => void; requestRender: (force?: boolean) => void };
  private theme: import('../theme/theme.ts').ThemeController;
  private keybindings: { matches: (data: string, key: string) => boolean };
  private childComponent: Component | undefined;

  constructor(
    factory: ExtensionCustomFactory,
    ui: { stop: () => void; start: () => void; requestRender: (force?: boolean) => void },
    theme: import('../theme/theme.ts').ThemeController,
    keybindings: { matches: (data: string, key: string) => boolean },
    options?: ExtensionCustomOptions,
  ) {
    super();
    this.factory = factory;
    this.ui = ui;
    this.theme = theme;
    this.keybindings = keybindings;
    this.options = options ?? {};

    const _close = (_result: unknown) => {
      this.ui.requestRender();
    };

    this.childComponent = this.factory(this.ui, this.theme, this.keybindings, _close);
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
 * Helper to create an extension custom component for inline rendering.
 */
export function createInlineCustom(
  factory: ExtensionCustomFactory,
  ui: { stop: () => void; start: () => void; requestRender: (force?: boolean) => void },
  theme: import('../theme/theme.ts').ThemeController,
  keybindings: { matches: (data: string, key: string) => boolean },
): Component {
  return new ExtensionCustomComponent(factory, ui, theme, keybindings, { overlay: false });
}

/**
 * Helper to create an extension custom component for overlay rendering.
 */
export function createOverlayCustom(
  factory: ExtensionCustomFactory,
  ui: { stop: () => void; start: () => void; requestRender: (force?: boolean) => void },
  theme: import('../theme/theme.ts').ThemeController,
  keybindings: { matches: (data: string, key: string) => boolean },
  options: ExtensionCustomOptions = {},
  _onHandle?: (handle: OverlayHandle) => void,
): { component: Component; handle: OverlayHandle } {
  const _close = (_result: unknown) => {
    ui.requestRender();
  };
  const component = new ExtensionCustomComponent(factory, ui, theme, keybindings, {
    ...options,
    overlay: true,
  });
  return { component, handle: undefined as unknown as OverlayHandle };
}
