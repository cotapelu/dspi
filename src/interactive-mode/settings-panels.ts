/**
 * Settings submenu extracted from `ui-panels.ts`.
 */
import { SteppedSubmenu } from './components/settings-submenu.ts';
import type { UIContext } from './ui-types.ts';

/** Stepped settings submenu (additional settings groups). */
/** The settings submenu's groups: editor, session, display, advanced. */
const SETTINGS_SUBMENU_STEPS = [
  {
    key: 'editor',
    title: 'Editor Settings',
    description: 'Configure editor behavior',
    options: () => [
      {
        value: 'editorPadding',
        label: 'Editor padding',
        description: 'Padding around editor text',
      },
      {
        value: 'outputPadding',
        label: 'Output padding',
        description: 'Padding around output blocks',
      },
      {
        value: 'autocompleteMaxVisible',
        label: 'Autocomplete max visible',
        description: 'Maximum items in autocomplete list',
      },
    ],
  },
  {
    key: 'session',
    title: 'Session Settings',
    description: 'Configure session behavior',
    options: () => [
      {
        value: 'doubleEscapeAction',
        label: 'Double Escape action',
        description: 'Action on double Escape press',
      },
      {
        value: 'treeFilterMode',
        label: 'Tree filter mode',
        description: 'Default filter mode for session tree',
      },
    ],
  },
  {
    key: 'display',
    title: 'Display Settings',
    description: 'Configure display behavior',
    options: () => [
      {
        value: 'cacheMissNotices',
        label: 'Cache miss notices',
        description: 'Show notices when cache misses occur',
      },
      {
        value: 'collapseChangelog',
        label: 'Collapse changelog',
        description: 'Collapse changelog entries by default',
      },
      { value: 'quietStartup', label: 'Quiet startup', description: 'Suppress startup messages' },
    ],
  },
  {
    key: 'advanced',
    title: 'Advanced Settings',
    description: 'Configure advanced options',
    options: () => [
      {
        value: 'installTelemetry',
        label: 'Install telemetry',
        description: 'Enable installation telemetry',
      },
      {
        value: 'defaultProjectTrust',
        label: 'Default project trust',
        description: 'Default trust level for projects',
      },
      {
        value: 'terminalProgress',
        label: 'Terminal progress (OSC 9;4)',
        description: 'Show terminal progress indicator',
      },
    ],
  },
];

export async function openSettingsSubmenu(ctx: UIContext): Promise<void> {
  const submenu = new SteppedSubmenu(
    SETTINGS_SUBMENU_STEPS,
    (context) => {
      ctx.add('Settings Submenu', `Completed: ${JSON.stringify(context)}`);
    },
    ctx.dismissPanel,
    { initialContext: {} }
  );
  ctx.showPanel(submenu);
}
