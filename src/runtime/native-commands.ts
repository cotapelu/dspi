import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { CommandDefinitionId, type CommandResult } from '@deepseek-ai/dsh-commands';
import type {} from '@deepseek-ai/dsh-working-directory';
import type { SessionId } from '@deepseek-ai/dsh-session';
import { ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import {
  flushLiveSessionLog,
  readSessionLogText,
  sessionLogExportDeps,
  streamSessionLogZip,
  type SessionLogExportReady,
} from '@deepseek-ai/dsh-session-log-export';
import { open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';

const FILE_PERM_PRIVATE = 0o600;

async function handleExportCommand(
  agent: Agent,
  rawInput: string,
  signal: AbortSignal,
  ctx: Context
): Promise<CommandResult> {
  const id: SessionId = agent.session.id;
  const directory = { cwd: await ctx.workingDirectory.ensure(agent) };
  const deps = sessionLogExportDeps(ctx);
  if (!deps.sessionQuery || !deps.sessionPersistence || !deps.attachments)
    throw new Error('Session export services unavailable');
  await flushLiveSessionLog(deps, id, signal);
  const content = await readSessionLogText(deps.sessionPersistence, id, signal);
  if (content === undefined) throw new Error('Session log not found');
  const path = resolve(directory.cwd, rawInput.trim() || `${id}.zip`);
  await writeSessionLogZip(deps as SessionLogExportReady, content, id, path, signal);
  return { kind: 'success', text: `Exported ${path}` };
}

async function writeSessionLogZip(
  deps: SessionLogExportReady,
  content: string,
  id: SessionId,
  path: string,
  signal: AbortSignal
): Promise<void> {
  const file = await open(path, 'wx', FILE_PERM_PRIVATE);
  try {
    await pipeline(
      streamSessionLogZip(deps, content, id, true, 6, signal),
      file.createWriteStream(),
      { signal }
    );
  } finally {
    await file.close();
  }
}

async function handleEffortCommand(
  agent: Agent,
  rawInput: string,
  signal: AbortSignal,
  ctx: Context
): Promise<CommandResult> {
  const current = agent.model.current();
  if (!current) throw new Error('No model selected');
  const info = await ctx.llm.resolveModelInfo(current.provider, current.model, signal);
  const level = rawInput.trim();
  if (!level || level === 'undefined')
    return {
      kind: 'success',
      text: `Effort: ${current.reasoningEffort ?? 'default'} · available: default${info.reasoning?.efforts.map((item) => `, ${item.id}`).join('') ?? ''}`,
    };
  const efforts = info.reasoning?.efforts ?? [];
  if (level !== 'default' && !efforts.some((item) => item.id === level))
    throw new Error(`Unsupported effort: ${level}`);
  const selection = {
    provider: current.provider,
    model: current.model,
    ...(level === 'default' ? {} : { reasoningEffort: ReasoningEffortId(level) }),
  };
  await ctx.llm.resolveCallConfig(selection, signal);
  agent.model.select(selection);
  return { kind: 'success', text: `Effort set to ${level}` };
}

export function registerCommands(ctx: Context) {
  ctx.effect(
    () =>
      ctx.commands.register({
        definitionId: CommandDefinitionId('@deepseek-ai/dsh-session-log-export'),
        name: 'export',
        description: 'Export this session, descendants and attachments as ZIP',
        input: { hint: '[destination.zip]' },
        handler: async ({ agent, rawInput, signal }) =>
          handleExportCommand(agent, rawInput, signal, ctx),
      }),
    'dspi: export'
  );

  ctx.effect(
    () =>
      ctx.commands.register({
        name: 'effort',
        description: 'Set reasoning effort for the current model',
        input: { hint: '[level | default]' },
        handler: async ({ agent, rawInput, signal }) =>
          handleEffortCommand(agent, rawInput, signal, ctx),
      }),
    'dspi: effort'
  );
}
