/**
 * Job-control commands (`/ps`, `/job`), split out of ./ui-commands.ts.
 */

import type { UIContext } from './ui-types.ts';
import { HANDLED, type CommandResult } from './commands-core.ts';

// ===== Job control =====

/** Append one job's output to the transcript (the `ps` presentation). */
async function showJobOutput(ctx: UIContext, text: string): Promise<void> {
  const { Text } = await import('@earendil-works/pi-tui');
  const { safeText } = await import('./theme.ts');
  ctx.transcript.addChild(new Text(safeText(text), 1, 1));
  ctx.tui.requestRender();
}

/** The picker fallback when `/ps` or `/stop` names no job. */
async function openJobPicker(
  ctx: UIContext,
  stopping: boolean,
  perform: (id: string) => Promise<void>,
  handleError: (error: unknown) => void
): Promise<void> {
  const { SearchPicker } = await import('./picker.ts');
  const picker = new SearchPicker(
    [],
    stopping ? 'Stop job' : 'Background jobs',
    Math.max(1, Math.min(6, ctx.tui.terminal.rows - 10)),
    undefined,
    true
  );
  picker.onSelect = (id) => {
    void perform(id).catch(handleError);
  };
  picker.setLoading();
  void ctx.runtime
    .jobs()
    .then((jobs: import('../runtime/runtime.ts').JobInfo[]) => {
      if (!ctx.selecting) return;
      picker.setItems(
        jobs
          .filter(
            (job: import('../runtime/runtime.ts').JobInfo) =>
              !stopping || job.status === 'running' || job.status === 'stopping'
          )
          .map((job: import('../runtime/runtime.ts').JobInfo) => ({
            value: job.id,
            label: job.label,
            description: `${job.status} · ${job.id}${job.progress ? ' · ' + job.progress : ''}`,
          }))
      );
      ctx.tui.requestRender();
    })
    .catch((error: unknown) => {
      if (ctx.selecting) ctx.dismissPanel();
      handleError(error);
    });
}

export async function cmdJobControl(
  ctx: UIContext,
  trimmed: string
): Promise<CommandResult | undefined> {
  const jobCommand = /^\/(ps|stop)(?:\s+(\S+))?$/.exec(trimmed);
  if (!jobCommand) return undefined;
  const stopping = jobCommand[1] === 'stop';
  const handleError = (error: unknown) =>
    ctx.add('Error', error instanceof Error ? error.message : String(error));
  const perform = async (id: string) => {
    const result = await ctx.runtime.job(id, stopping);
    const text = typeof result === 'string' ? result : (result?.text ?? '');
    if (stopping) ctx.add('Job', `${id} · ${text || 'stopped'}`);
    else await showJobOutput(ctx, text);
  };
  if (jobCommand[2]) void perform(jobCommand[2]).catch(handleError);
  else await openJobPicker(ctx, stopping, perform, handleError);
  return HANDLED;
}
