import { test } from 'vite-plus/test';
import assert from 'node:assert/strict';
import {
  ExtensionWidget,
  ExtensionWidgetRegistry,
  createExtensionWidgetContainer,
  extensionWidgets,
} from '../src/interactive-mode/extensions.ts';
import { Container } from '@earendil-works/pi-tui';

test('ExtensionWidgetRegistry registers and unregisters widgets', () => {
  const registry = new ExtensionWidgetRegistry();
  const widget: ExtensionWidget = {
    id: 'test-widget',
    name: 'Test Widget',
    component: new Container(),
    position: 'above',
  };

  registry.register(widget);
  const widgets = registry.getAll();
  assert.equal(widgets.length, 1);
  assert.equal(widgets[0].id, 'test-widget');

  registry.unregister('test-widget');
  assert.equal(registry.getAll().length, 0);
});

test('ExtensionWidgetRegistry throws on duplicate id', () => {
  const registry = new ExtensionWidgetRegistry();
  const widget: ExtensionWidget = {
    id: 'test-widget',
    name: 'Test Widget',
    component: new Container(),
    position: 'above',
  };

  registry.register(widget);
  assert.throws(() => registry.register(widget), /already registered/);
});

test('ExtensionWidgetRegistry filters by position', () => {
  const registry = new ExtensionWidgetRegistry();
  const widgetAbove: ExtensionWidget = {
    id: 'above-widget',
    name: 'Above Widget',
    component: new Container(),
    position: 'above',
    priority: 10,
  };
  const widgetBelow: ExtensionWidget = {
    id: 'below-widget',
    name: 'Below Widget',
    component: new Container(),
    position: 'below',
    priority: 5,
  };

  registry.register(widgetAbove);
  registry.register(widgetBelow);

  const aboveWidgets = registry.getWidgets('above');
  const belowWidgets = registry.getWidgets('below');

  assert.equal(aboveWidgets.length, 1);
  assert.equal(aboveWidgets[0].id, 'above-widget');
  assert.equal(belowWidgets.length, 1);
  assert.equal(belowWidgets[0].id, 'below-widget');
});

test('ExtensionWidgetRegistry sorts by priority', () => {
  const registry = new ExtensionWidgetRegistry();
  const widget1: ExtensionWidget = {
    id: 'widget-1',
    name: 'Widget 1',
    component: new Container(),
    position: 'above',
    priority: 10,
  };
  const widget2: ExtensionWidget = {
    id: 'widget-2',
    name: 'Widget 2',
    component: new Container(),
    position: 'above',
    priority: 5,
  };
  const widget3: ExtensionWidget = {
    id: 'widget-3',
    name: 'Widget 3',
    component: new Container(),
    position: 'above',
    priority: 15,
  };

  registry.register(widget1);
  registry.register(widget2);
  registry.register(widget3);

  const widgets = registry.getWidgets('above');
  assert.equal(widgets.length, 3);
  assert.equal(widgets[0].id, 'widget-2'); // priority 5 (lowest first)
  assert.equal(widgets[1].id, 'widget-1'); // priority 10
  assert.equal(widgets[2].id, 'widget-3'); // priority 15
});

test('ExtensionWidgetRegistry handles missing priority', () => {
  const registry = new ExtensionWidgetRegistry();
  const widget1: ExtensionWidget = {
    id: 'widget-1',
    name: 'Widget 1',
    component: new Container(),
    position: 'above',
    // no priority
  };
  const widget2: ExtensionWidget = {
    id: 'widget-2',
    name: 'Widget 2',
    component: new Container(),
    position: 'above',
    priority: 5,
  };

  registry.register(widget1);
  registry.register(widget2);

  const widgets = registry.getWidgets('above');
  // Widget without priority (undefined = 0) comes first
  assert.equal(widgets[0].id, 'widget-1');
  assert.equal(widgets[1].id, 'widget-2');
});

test('ExtensionWidgetRegistry getAll returns all widgets', () => {
  const registry = new ExtensionWidgetRegistry();
  const widget1: ExtensionWidget = {
    id: 'widget-1',
    name: 'Widget 1',
    component: new Container(),
    position: 'above',
  };
  const widget2: ExtensionWidget = {
    id: 'widget-2',
    name: 'Widget 2',
    component: new Container(),
    position: 'below',
  };

  registry.register(widget1);
  registry.register(widget2);

  const all = registry.getAll();
  assert.equal(all.length, 2);
});

test('ExtensionWidgetRegistry dispatchShortcut calls handleShortcut', () => {
  const registry = new ExtensionWidgetRegistry();
  let shortcutHandled = false;

  const widget: ExtensionWidget = {
    id: 'shortcut-widget',
    name: 'Shortcut Widget',
    component: new Container(),
    position: 'above',
    handleShortcut: (data: string) => {
      if (data === 'test-shortcut') {
        shortcutHandled = true;
        return true;
      }
      return false;
    },
  };

  registry.register(widget);

  // Should return false for unknown shortcut
  assert.equal(registry.dispatchShortcut('unknown'), false);
  assert.equal(shortcutHandled, false);

  // Should return true and call handler for known shortcut
  assert.equal(registry.dispatchShortcut('test-shortcut'), true);
  assert.equal(shortcutHandled, true);
});

test('ExtensionWidgetRegistry dispatchShortcut tries above then below', () => {
  const registry = new ExtensionWidgetRegistry();
  let aboveHandled = false;
  let belowHandled = false;

  const aboveWidget: ExtensionWidget = {
    id: 'above-widget',
    name: 'Above Widget',
    component: new Container(),
    position: 'above',
    handleShortcut: (data: string) => {
      if (data === 'test') {
        aboveHandled = true;
        return true;
      }
      return false;
    },
  };

  const belowWidget: ExtensionWidget = {
    id: 'below-widget',
    name: 'Below Widget',
    component: new Container(),
    position: 'below',
    handleShortcut: (data: string) => {
      if (data === 'test') {
        belowHandled = true;
        return true;
      }
      return false;
    },
  };

  registry.register(aboveWidget);
  registry.register(belowWidget);

  // Above widget should be tried first and consume the shortcut
  assert.equal(registry.dispatchShortcut('test'), true);
  assert.equal(aboveHandled, true);
  assert.equal(belowHandled, false); // Below widget should not be called
});

test('ExtensionWidgetRegistry dispatchShortcut catches errors', () => {
  const registry = new ExtensionWidgetRegistry();
  const widget: ExtensionWidget = {
    id: 'error-widget',
    name: 'Error Widget',
    component: new Container(),
    position: 'above',
    handleShortcut: () => {
      throw new Error('widget error');
    },
  };

  registry.register(widget);

  // Should not throw, just return false
  assert.equal(registry.dispatchShortcut('test'), false);
});

test('createExtensionWidgetContainer creates container with widgets', () => {
  const registry = new ExtensionWidgetRegistry();
  const widget: ExtensionWidget = {
    id: 'test-widget',
    name: 'Test Widget',
    component: new Container(),
    position: 'above',
  };

  registry.register(widget);
  const container = createExtensionWidgetContainer(registry, 'above');

  assert.ok(container instanceof Container);
  // Container should have children (title + widget component)
  assert.ok(container.children.length >= 1);
});

test('createExtensionWidgetContainer returns empty container when no widgets', () => {
  const registry = new ExtensionWidgetRegistry();
  const container = createExtensionWidgetContainer(registry, 'above');

  assert.ok(container instanceof Container);
  // Should have no children when no widgets
  assert.equal(container.children.length, 0);
});

test('createExtensionWidgetContainer filters by position', () => {
  const registry = new ExtensionWidgetRegistry();
  const aboveWidget: ExtensionWidget = {
    id: 'above-widget',
    name: 'Above Widget',
    component: new Container(),
    position: 'above',
  };
  const belowWidget: ExtensionWidget = {
    id: 'below-widget',
    name: 'Below Widget',
    component: new Container(),
    position: 'below',
  };

  registry.register(aboveWidget);
  registry.register(belowWidget);

  const aboveContainer = createExtensionWidgetContainer(registry, 'above');
  const belowContainer = createExtensionWidgetContainer(registry, 'below');

  // Above container should have the above widget
  assert.ok(aboveContainer.children.length >= 1);
  // Below container should have the below widget
  assert.ok(belowContainer.children.length >= 1);
});

test('ExtensionWidget interface is exported', () => {
  const widget: ExtensionWidget = {
    id: 'test',
    name: 'Test',
    component: new Container(),
    position: 'above',
    status: () => 'status',
    handleShortcut: (_data) => false,
  };
  assert.ok(typeof widget.id === 'string');
  assert.ok(typeof widget.name === 'string');
  assert.ok(typeof widget.component === 'object');
  assert.ok(['above', 'below'].includes(widget.position));
});

test('ExtensionWidgetRegistry instance is exported', () => {
  assert.ok(extensionWidgets instanceof ExtensionWidgetRegistry);
});

test('ExtensionWidget optional properties', () => {
  const widget: ExtensionWidget = {
    id: 'test',
    name: 'Test',
    component: new Container(),
    position: 'below',
    priority: 1,
    status: () => 'custom status',
    handleShortcut: (data) => data === 'trigger',
  };

  assert.equal(widget.priority, 1);
  assert.equal(widget.status?.(), 'custom status');
  assert.equal(widget.handleShortcut?.('trigger'), true);
  assert.equal(widget.handleShortcut?.('other'), false);
});

test('ExtensionWidgetRegistry unregister removes widget', () => {
  const registry = new ExtensionWidgetRegistry();
  const widget: ExtensionWidget = {
    id: 'test-widget',
    name: 'Test Widget',
    component: new Container(),
    position: 'above',
  };

  registry.register(widget);
  assert.equal(registry.getAll().length, 1);

  registry.unregister('test-widget');
  assert.equal(registry.getAll().length, 0);

  // Unregistering non-existent id should not throw
  registry.unregister('non-existent');
  assert.equal(registry.getAll().length, 0);
});

test('ExtensionWidgetRegistry getWidgets returns empty array for unknown position', () => {
  const registry = new ExtensionWidgetRegistry();
  const widgets = registry.getWidgets('above');
  assert.deepEqual(widgets, []);
});

test('ExtensionWidgetRegistry dispatchShortcut returns false for empty registry', () => {
  const registry = new ExtensionWidgetRegistry();
  assert.equal(registry.dispatchShortcut('anything'), false);
});
