import { afterEach, describe, expect, it, vi } from 'vitest';
import { Text } from '@earendil-works/pi-tui';
import { SearchPicker } from '../src/interactive-mode/picker.ts';
import { cmdJobControl } from '../src/interactive-mode/commands-jobs.ts';
import { HANDLED } from '../src/interactive-mode/commands-core.ts';
import type { UIContext } from '../src/interactive-mode/ui-types.ts';

interface JobRow {
  id: string;
  label: string;
  status: string;
  progress?: string;
}

function makeCtx(overrides: { jobs?: JobRow[]; selecting?: boolean } = {}) {
  const children: unknown[] = [];
  const raw = {
    transcript: {
      addChild: vi.fn((child: unknown) => {
        children.push(child);
      }),
    },
    tui: { requestRender: vi.fn(), terminal: { rows: 30 } },
    runtime: {
      jobs: vi.fn().mockResolvedValue(overrides.jobs ?? []),
      job: vi.fn(),
    },
    add: vi.fn(),
    selecting: overrides.selecting ?? true,
    dismissPanel: vi.fn(),
  };
  return { ctx: raw as unknown as UIContext, raw, children };
}

/** Let the fire-and-forget promise chains inside cmdJobControl settle. */
const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('cmdJobControl', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ignores commands that are not /ps or /stop', async () => {
    const { ctx } = makeCtx();
    expect(await cmdJobControl(ctx, '/help')).toBeUndefined();
    expect(await cmdJobControl(ctx, '/ps extra args')).toBeUndefined();
  });

  it('/ps with a job id renders the job output into the transcript', async () => {
    const { ctx, raw, children } = makeCtx();
    raw.runtime.job.mockResolvedValue('job output text');
    const result = await cmdJobControl(ctx, '/ps job-1');
    expect(result).toBe(HANDLED);
    expect(raw.runtime.job).toHaveBeenCalledWith('job-1', false);
    await vi.waitFor(() => expect(children).toHaveLength(1));
    expect(children[0]).toBeInstanceOf(Text);
    expect(raw.tui.requestRender).toHaveBeenCalled();
  });

  it('/stop with a job id announces the stopped job', async () => {
    const { ctx, raw, children } = makeCtx();
    raw.runtime.job.mockResolvedValue({ text: 'killed' });
    await cmdJobControl(ctx, '/stop job-2');
    await vi.waitFor(() => expect(raw.add).toHaveBeenCalledWith('Job', 'job-2 · killed'));
    expect(children).toHaveLength(0);
  });

  it('/stop falls back to "stopped" when the result carries no text', async () => {
    const { ctx, raw } = makeCtx();
    raw.runtime.job.mockResolvedValue({ text: '' });
    await cmdJobControl(ctx, '/stop job-3');
    await vi.waitFor(() => expect(raw.add).toHaveBeenCalledWith('Job', 'job-3 · stopped'));
  });

  it('handles a non-Error rejection from job()', async () => {
    const { ctx, raw } = makeCtx();
    raw.runtime.job.mockRejectedValue('plain failure');
    await cmdJobControl(ctx, '/ps job-x');
    await vi.waitFor(() => expect(raw.add).toHaveBeenCalledWith('Error', 'plain failure'));
  });

  it('/ps without a job id opens the picker with all jobs mapped', async () => {
    const setItems = vi.spyOn(SearchPicker.prototype, 'setItems');
    const setLoading = vi.spyOn(SearchPicker.prototype, 'setLoading');
    const { ctx, raw } = makeCtx({
      jobs: [
        { id: 'j1', label: 'Job one', status: 'running', progress: '50%' },
        { id: 'j2', label: 'Job two', status: 'done' },
      ],
    });
    await cmdJobControl(ctx, '/ps');
    await vi.waitFor(() => expect(setItems).toHaveBeenCalled());
    expect(setLoading).toHaveBeenCalled();
    // setLoading() internally fills the picker with []; the jobs-resolved
    // call is the first one carrying real items.
    const fillCall = setItems.mock.calls.find((call) => call[0].length > 0);
    expect(fillCall?.[0]).toEqual([
      { value: 'j1', label: 'Job one', description: 'running · j1 · 50%' },
      { value: 'j2', label: 'Job two', description: 'done · j2' },
    ]);
  });

  it('/stop picker only lists running or stopping jobs', async () => {
    const setItems = vi.spyOn(SearchPicker.prototype, 'setItems');
    const { ctx, raw } = makeCtx({
      jobs: [
        { id: 'j1', label: 'a', status: 'running' },
        { id: 'j2', label: 'b', status: 'done' },
        { id: 'j3', label: 'c', status: 'stopping' },
      ],
    });
    await cmdJobControl(ctx, '/stop');
    await vi.waitFor(() => expect(setItems).toHaveBeenCalled());
    const fillCall = setItems.mock.calls.find((call) => call[0].length > 0);
    const items = fillCall?.[0] as { value: string }[];
    expect(items.map((item) => item.value)).toEqual(['j1', 'j3']);
  });

  it('dismisses the picker and reports when jobs() fails while selecting', async () => {
    const { ctx, raw } = makeCtx();
    raw.runtime.jobs.mockRejectedValue(new Error('jobs boom'));
    await cmdJobControl(ctx, '/ps');
    await vi.waitFor(() => {
      expect(raw.dismissPanel).toHaveBeenCalled();
      expect(raw.add).toHaveBeenCalledWith('Error', 'jobs boom');
    });
  });

  it('skips filling the picker when no panel is selecting anymore', async () => {
    const setItems = vi.spyOn(SearchPicker.prototype, 'setItems');
    const { ctx, raw } = makeCtx({
      jobs: [{ id: 'j1', label: 'a', status: 'running' }],
      selecting: false,
    });
    await cmdJobControl(ctx, '/ps');
    expect(raw.runtime.jobs).toHaveBeenCalled();
    await flush();
    // setLoading() always fills []; the selecting=false guard means no call
    // ever carries the job rows.
    const filled = setItems.mock.calls.filter((call) => call[0].length > 0);
    expect(filled).toHaveLength(0);
  });
});
