import type { Component } from '@earendil-works/pi-tui';

/**
 * Extension Widgets System
 *
 * Enhanced widget system for extensions to add UI components above
 * or below the editor. Extends the base extensionWidgets registry.
 * Ported from pi-coding-agent's `extension-widgets.js`.
 */

export interface ExtensionWidget {
  /** Unique identifier for the widget. */
  key: string;
  /** The component or string array to render. */
  content: Component | string[];
  /** Options for the widget. */
  options?: {
    /** Placement relative to the editor. */
    placement: 'aboveEditor' | 'belowEditor';
    /** Optional priority for ordering (lower = first). */
    priority?: number;
    /** Optional one-line status for the footer's extension row. */
    status?: () => string | undefined;
    /** Optional keyboard shortcut handler. */
    handleShortcut?: (data: string) => boolean;
  };
}

export interface ExtensionWidgetRegistry {
  /** Register a new widget. */
  setExtensionWidget(
    key: string,
    content: Component | string[],
    options?: ExtensionWidget['options'],
  ): void;
  /** Clear all widgets. */
  clearExtensionWidgets(): void;
  /** Get all widgets for a position. */
  getWidgets(position: 'aboveEditor' | 'belowEditor'): ExtensionWidget[];
  /** Get all registered widgets. */
  getAllWidgets(): ExtensionWidget[];
}

/**
 * Create a new extension widget registry.
 */
export function createExtensionWidgetRegistry(): ExtensionWidgetRegistry {
  const widgets: Map<string, ExtensionWidget> = new Map();

  function setExtensionWidget(
    key: string,
    content: Component | string[],
    options?: ExtensionWidget['options'],
  ): void {
    widgets.set(key, { key, content, options });
  }

  function clearExtensionWidgets(): void {
    widgets.clear();
  }

  function getWidgets(position: 'aboveEditor' | 'belowEditor'): ExtensionWidget[] {
    return Array.from(widgets.values())
      .filter((w) => w.options?.placement === position)
      .sort((a, b) => (a.options?.priority ?? 0) - (b.options?.priority ?? 0));
  }

  function getAllWidgets(): ExtensionWidget[] {
    return Array.from(widgets.values());
  }

  return {
    setExtensionWidget,
    clearExtensionWidgets,
    getWidgets,
    getAllWidgets,
  };
}

/**
 * Global widget registry instance.
 */
export const extensionWidgetRegistry = createExtensionWidgetRegistry();

/**
 * Helper to set a widget.
 */
export function setExtensionWidget(
  key: string,
  content: Component | string[],
  options?: ExtensionWidget['options'],
): void {
  extensionWidgetRegistry.setExtensionWidget(key, content, options);
}

/**
 * Helper to clear all widgets.
 */
export function clearExtensionWidgets(): void {
  extensionWidgetRegistry.clearExtensionWidgets();
}

/**
 * Helper to get widgets for a position.
 */
export function getExtensionWidgets(position: 'aboveEditor' | 'belowEditor'): ExtensionWidget[] {
  return extensionWidgetRegistry.getWidgets(position);
}
