/** CLI help text and per-command pages, kept out of cli.ts to keep it under the file-size limit. */

import { terminalColor } from './interactive-mode/theme.ts';

const color = terminalColor(process.stdout);
const heading = (text: string) => (color ? `\x1b[1;38;2;77;107;254m${text}\x1b[0m` : text);
const bold = (text: string) => (color ? `\x1b[1m${text}\x1b[22m` : text);
const row = (name: string, description: string) => `  ${bold(name.padEnd(24))}${description}`;
const flagHelp: Record<string, string> = {
  provider: row('--provider <id>', 'Provider (default: last used, then deepseek-official)'),
  model: row('--model <id>', 'Model (default: last used or provider default)'),
  effort: row('--effort <level>', 'Initial reasoning effort'),
  permission: row('--permission <preset>', 'Permission preset for ask (default: dsh policy)'),
  cwd: row('--cwd <path>', 'Working directory (default: current directory)'),
  home: row('--home <path>', 'DSH home directory'),
  resume: row('--resume <id>', 'Continue a saved conversation'),
  patch: row('--patch <path>', 'Additional dsh Cordis patch (repeatable)'),
  list: row('--list', 'List providers and model IDs'),
  version: row('-v, --version', 'Show version'),
  help: row('-h, --help', 'Show help'),
};
const help = `${bold('dspi')} — TUI Interactive Mode Coding Agent for DeepSeek Harness, built with DSH, pi-coding-agent interactive mode, pi-tui, pi-ai for everyday vibe code.

${heading('Usage:')}
  ${bold('dspi')} [flags]
  ${bold('dspi <command>')} [arguments] [flags]
  echo "prompt" | ${bold('dspi ask')} [flags]

${heading('Commands:')}
${row('ask [prompt]', 'Run one noninteractive request')}
${row('resume [session-id]', 'Continue a saved conversation')}
${row('login [provider]', 'Log in with OAuth or an API key')}
${row('logout [provider]', 'Remove saved provider credentials')}
${row('upgrade', 'Update dspi to the latest version')}

${heading('Flags:')}
${Object.values(flagHelp).join('\n')}
`;
function commandHelp(command: string): string {
  const page = commandPages[command]!;
  return [
    `${bold('dspi ' + command)} — ${page.description}`,
    '',
    heading('Usage:'),
    `  ${bold('dspi')} ${page.usage}`,
    ...(page.argument ? ['', heading('Arguments:'), row(...page.argument)] : []),
    '',
    heading('Flags:'),
    ...[...page.flags, 'help'].map((flag) => flagHelp[flag]),
    '',
  ].join('\n');
}
const connectionFlags = ['provider', 'model', 'effort', 'cwd', 'home', 'patch'];
const authFlags = ['cwd', 'home', 'patch'];
const commandPages: Record<
  string,
  { description: string; usage: string; argument?: [string, string]; flags: string[] }
> = {
  ask: {
    description: 'Run one noninteractive request.',
    usage: 'ask [prompt] [flags]',
    argument: ['[prompt]', 'Prompt text; piped stdin is appended'],
    flags: [...connectionFlags, 'permission', 'resume'],
  },
  resume: {
    description: 'Continue a saved conversation in the TUI.',
    usage: 'resume [session-id] [flags]',
    argument: ['[session-id]', 'ID of the conversation to continue; omit to choose a session'],
    flags: connectionFlags,
  },
  login: {
    description: 'Log in to a provider without creating a conversation.',
    usage: 'login [provider] [flags]',
    argument: ['[provider]', 'Provider ID (optional; codex = openai-codex)'],
    flags: authFlags,
  },
  logout: {
    description: 'Remove locally saved provider credentials.',
    usage: 'logout [provider] [flags]',
    argument: ['[provider]', 'Provider ID (optional; codex = openai-codex)'],
    flags: authFlags,
  },
  upgrade: { description: 'Update dspi to the latest version.', usage: 'upgrade', flags: [] },
};

export { commandHelp, help };
