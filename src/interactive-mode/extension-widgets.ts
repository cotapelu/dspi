import { type Component, Container, Text } from '@earendil-works/pi-tui';
import { extensionWidgets } from './extensions.ts';

/**
 * Extension Widgets System
 *
 * Thin adapter over the live registry in `extensions.ts`.
 *
 * There used to be two parallel registries: `extensions.ts` (the one `ui.ts`
 * places above/below the editor and `ui-keybindings.ts` asks for input) and a
 * second factory here with a different shape. Nothing ever populated the
 * second one, so a widget registered through this module was invisible to the
 * layout — that is why `createExtensionWidgetContainer` showed nothing. The
 * methods named in `TUI-NEED.md` (`setExtensionWidget`, `clearExtensionWidgets`,
 * `getWidgets`) are kept as the flat API the extension UI context exposes; they
 * now write through to the single registry the TUI reads.
 */

/** Where a widget sits relative to the editor. */
export type ExtensionWidgetPlacement = 'aboveEditor' | 'belowEditor';

/** Options accepted by `setExtensionWidget`. */
export interface ExtensionWidgetOptions {
  placement: ExtensionWidgetPlacement;
  /** Lower numbers render first. */
  priority?: number;
  /** One-line status for the footer's extension row. */
  status?: () => string | undefined;
  /** Return true to consume the key before the editor sees it. */
  handleShortcut?: (data: string) => boolean;
}

/**
 * The registry the TUI reads. `ExtensionWidgetRegistry` is the class in
 * `extensions.ts`; this alias exists so callers do not import both modules.
 */
export type ExtensionWidgetRegistry = typeof extensionWidgets;

/**
 * Register (or replace) a widget.
 *
 * `extensions.ts` keys widgets by `id` and demands a `Component`, so the
 * string-array form is wrapped in a read-only `Text` component and a content
 * object is rejected loudly rather than silently dropped.
 */
export function setExtensionWidget(
  key: string,
  content: Component | string[],
  options?: ExtensionWidgetOptions,
): void {
  if (options === undefined)
    throw new Error(`setExtensionWidget(${key}): options with a placement is required`);
  // A Container is always produced: the layout slot renders whatever the
  // widget registered, and only a container can hold the widget's own children.
  const component = Array.isArray(content) ? contentAsComponent(content) : asContainer(content);
  extensionWidgets.register({
    id: key,
    name: key,
    component,
    position: options.placement === 'aboveEditor' ? 'above' : 'below',
    ...(options.priority === undefined ? {} : { priority: options.priority }),
    ...(options.status === undefined ? {} : { status: options.status }),
    ...(options.handleShortcut === undefined ? {} : { handleShortcut: options.handleShortcut }),
  });
}

/** Remove every widget this module (and `extensions.ts`) registered. */
export function clearExtensionWidgets(): void {
  for (const widget of extensionWidgets.getAll()) extensionWidgets.unregister(widget.id);
}

/** Widgets for one placement, ordered by priority. */
export function getExtensionWidgets(placement: ExtensionWidgetPlacement) {
  return extensionWidgets.getWidgets(placement === 'aboveEditor' ? 'above' : 'below');
}

/**
 * Widen a string array into the container the layout expects.
 *
 * `extensions.ts` types `component` as `Container` because it renders the
 * widget in a layout slot, so the flat string form is wrapped in a container
 * holding one text node rather than passed through as a bare component.
 */
function contentAsComponent(lines: string[]): Container {
  const container = new Container();
  container.addChild(new Text(lines.join('\n'), 0, 0));
  return container;
}

/**
 * Wrap a component in a container. A component an extension built for the
 * inline case has no `addChild`, so it is adopted rather than re-parented.
 */
function asContainer(component: Component): Container {
  if (component instanceof Container) return component;
  const container = new Container();
  container.addChild(component);
  return container;
}
