import type { SlashCommand } from '@earendil-works/pi-tui';
import type { CommandDescriptor } from '../runtime/contract.ts';

const localCommands: SlashCommand[] = [
  { name: 'clear', description: 'Clear the terminal and start a new chat' },
  { name: 'resume', description: 'Resume a saved conversation' },
  { name: 'cd', description: 'Change the working directory' },
  { name: 'model', description: 'Switch provider and model' },
  {
    name: 'login',
    argumentHint: '[provider]',
    description: 'Log in to a provider',
  },
  {
    name: 'logout',
    argumentHint: '[provider]',
    description: 'Remove saved credentials',
  },
  {
    name: 'file',
    argumentHint: '<path> | clear',
    description: 'Attach a file, or clear attachments',
  },
  {
    name: 'dsh',
    argumentHint: '<command> [args]',
    description: 'Run a native dsh command',
  },
  { name: 'new', description: 'Start a new chat during a conversation' },
  { name: 'rename', argumentHint: '[title]', description: 'Rename this conversation' },
  { name: 'fork', description: 'Fork from a completed turn' },
  { name: 'archive', description: 'Archive a conversation' },
  { name: 'restore', description: 'Restore an archived conversation' },
  { name: 'pin', description: 'Pin a conversation' },
  { name: 'unpin', description: 'Unpin a conversation' },
  { name: 'ps', description: 'List background jobs' },
  { name: 'stop', description: 'Stop a background job' },
  { name: 'session', description: 'Show the session ID' },
  {
    name: 'status',
    description: 'Show model, usage, account, and settings',
  },
  { name: 'quit', description: 'Exit dspi' },
  { name: 'bug', argumentHint: '[description]', description: 'Report a bug with crash details' },
  {
    name: 'share',
    argumentHint: '[session-id]',
    description: 'Generate a share link for a session',
  },
  { name: 'changelog', description: 'Show the changelog' },
  { name: 'settings', description: 'Open settings' },
  { name: 'debug', description: 'Dump terminal render for debugging' },
  { name: 'copy', description: 'Copy last assistant message to clipboard' },
  { name: 'hotkeys', description: 'Show keyboard shortcuts' },
  { name: 'clone', description: 'Clone session at the newest turn' },
  { name: 'scoped-models', description: 'Show scoped models for current provider' },
  { name: 'config', description: 'Browse config namespaces, skills, and themes' },
  { name: 'tree', description: 'Show session event tree' },
  { name: 'todo', description: 'Show the agent todo checklist' },
  { name: 'agents', description: 'Show this session’s subagent children' },
  { name: 'trust', description: 'Set project trust (sandbox permissions)' },
  { name: 'import', description: 'Import session from JSONL file' },
  { name: 'reload', description: 'Reload plugin packages' },
  { name: 'goaldsp', description: 'Read the goal file and send it as a prompt' },
  { name: 'gndsp', description: 'Toggle auto-continue (reads GNDSP.md every idle turn)' },
  {
    name: 'loop',
    argumentHint: '[rounds] [duration] | off | status | config',
    description: 'Auto-continue the session (Ctrl+Y) for N rounds or a duration',
  },
  {
    name: 'vibe',
    argumentHint: '[explore | build | anything | on | off]',
    description: 'Let the agent delegate aggressively (Ctrl+Shift+Y)',
  },
];

const nativeCommands = [
  { name: 'compact', description: 'Summarize history to free context' },
  {
    name: 'effort',
    argumentHint: '[level | default]',
    description: 'Set reasoning effort for the current model',
  },
  {
    name: 'plan',
    argumentHint: '[off | message]',
    description: 'Enter or leave plan mode',
  },
  {
    name: 'goal',
    argumentHint: '[objective | clear | edit objective | pause | resume]',
    description: 'Create, inspect, or update a goal',
  },
  {
    name: 'permission',
    argumentHint: '[preset]',
    description: 'Show or choose a permission preset',
  },
  {
    name: 'feedback',
    argumentHint: '<text>',
    description: 'Send feedback about this conversation',
  },
  {
    name: 'export',
    argumentHint: '[path.zip]',
    description: 'Export this conversation as ZIP',
  },
];

const preferredOrder = [
  // Roughly ordered by expected usage, most → least frequent
  'model',
  'status',
  'session',
  'resume',
  'new',
  'clear',
  'cd',
  'file',
  'effort',
  'permission',
  'compact',
  'export',
  'plan',
  'goal',
  'feedback',
  'login',
  'logout',
  'rename',
  'fork',
  'archive',
  'restore',
  'pin',
  'unpin',
  'ps',
  'stop',
  'quit',
  'bug',
  'share',
  'changelog',
  'settings',
  // Developer/debug commands
  'debug',
  'copy',
  'hotkeys',
  'clone',
  'scoped-models',
  'config',
  'tree',
  'trust',
  'import',
  'reload',
  'goaldsp',
  'gndsp',
  'loop',
  'vibe',
  'dsh',
];

function rank(name: string): number {
  const index = preferredOrder.indexOf(name);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}

export function commandMenu(native?: readonly CommandDescriptor[]): SlashCommand[] {
  const commands = (
    native?.map((command) => {
      const known = nativeCommands.find((item) => item.name === command.name);
      return {
        name: command.name,
        description:
          known?.description ?? (command.description.trim() || 'Run a dsh plugin command'),
        argumentHint: known?.argumentHint ?? command.input?.hint,
      };
    }) ?? nativeCommands
  )
    .slice()
    .sort((a, b) => {
      const rankDiff = rank(a.name) - rank(b.name);
      if (rankDiff !== 0) return rankDiff;
      return a.name.localeCompare(b.name);
    });
  // Match pi-coding-agent's autocomplete layout: built-in (local) commands first,
  // then native/plugin commands. Built-ins win name collisions.
  const seen = new Set<string>();
  const ordered: SlashCommand[] = [];
  const combined = [...localCommands, ...commands].sort((a, b) => {
    const rankDiff = rank(a.name) - rank(b.name);
    if (rankDiff !== 0) return rankDiff;
    return a.name.localeCompare(b.name);
  });
  for (const command of combined) {
    if (seen.has(command.name)) continue;
    seen.add(command.name);
    ordered.push(command);
  }
  return ordered;
}
