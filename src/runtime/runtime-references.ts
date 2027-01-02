/**
 * Autocomplete / choice resolution for the runtime.
 *
 * Extracted from `runtime.ts` God Object (see P1-2). Purely a resolver over
 * DSH cordis services — no session lifecycle state of its own.
 */
import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { Session } from '@deepseek-ai/dsh-session';
import type { SessionSummary } from './contract.ts';
import type { SubagentDescendantListEntry } from '@deepseek-ai/dsh-subagent';
import { readdir } from 'node:fs/promises';
import { formatFileMention } from '@deepseek-ai/dsh-file-reference/grammar';
import { ValidationError, validateString } from './runtime-validation.ts';
import { traceDelegateOperation } from './operation-trace.ts';

/** Dependencies injected by the owning Runtime. */
export interface RuntimeReferencesDeps {
  ctx: Context;
  /** Resolves the current agent (throws when no model selected). */
  agent: () => Agent;
  /** Current session, or undefined when none is open. */
  session: () => Session | undefined;
  /** List of saved sessions. */
  sessions: () => Promise<SessionSummary[]>;
  /** Current working directory. */
  cd: () => Promise<string>;
}

/** One mention option returned by `references` / `choices`. */
export interface MentionOption {
  value: string;
  label: string;
  description?: string;
}

export interface ChoiceSet {
  current?: string;
  options: MentionOption[];
}

/** Resolves `@...` autocomplete mentions and slash-command choices. */
export class RuntimeReferences {
  private readonly ctx: Context;
  private readonly agent: () => Agent;
  private readonly session: () => Session | undefined;
  private readonly sessions: () => Promise<SessionSummary[]>;
  private readonly cd: () => Promise<string>;

  constructor(deps: RuntimeReferencesDeps) {
    this.ctx = deps.ctx;
    this.agent = deps.agent;
    this.session = deps.session;
    this.sessions = deps.sessions;
    this.cd = deps.cd;
  }

  /** `@path` / `@skill:` / `@agent:` mentions for the matched files. */
  async references(query: string, signal: AbortSignal): Promise<MentionOption[]> {
    validateString(query, 'query');
    traceDelegateOperation('references', 'references');
    const cwd = await this.cd();
    const [files, skills, children] = await this.referenceSources(query, cwd, signal);
    const needle = query.replace(/^(skill|agent):/, '').toLowerCase();
    return [
      ...this.fileReferences(files),
      ...this.skillReferences(query, needle, skills),
      ...this.subagentReferences(query, needle, children),
    ];
  }

  /** Slash-command choices: sessions / directories / mode / permissions. */
  async choices(
    kind: 'sessions' | 'directories' | 'mode' | 'permissions',
    value?: string
  ): Promise<ChoiceSet> {
    if (
      kind !== 'sessions' &&
      kind !== 'directories' &&
      kind !== 'mode' &&
      kind !== 'permissions'
    ) {
      throw new ValidationError('Unknown choice kind');
    }
    traceDelegateOperation('references', 'choices');
    if (kind === 'sessions') return this.sessionChoices();
    if (kind === 'directories') return this.directoryChoices();
    if (kind === 'mode') return this.modeChoices(value);
    return this.permissionChoices(value);
  }

  /** `@path` mentions for the matched files; a file with no mention shape is skipped. */
  fileReferences(files: readonly { path: string; kind: string }[]): MentionOption[] {
    return files.flatMap((file) => {
      const value = formatFileMention(file as Parameters<typeof formatFileMention>[0], false);
      return value
        ? [
            {
              value,
              label: '@' + file.path + (file.kind === 'directory' ? '/' : ''),
              description: file.kind,
            },
          ]
        : [];
    });
  }

  /** The three mention sources for `references`: files, skills, subagents. */
  private async referenceSources(query: string, cwd: string, signal: AbortSignal) {
    const skipFiles = query.startsWith('skill:') || query.startsWith('agent:');
    return Promise.all([
      skipFiles ? [] : (this.ctx.get('fileReferences')?.list(this.agent(), query, signal) ?? []),
      this.ctx.get('skills')?.list({ scope: this.agent(), cwd, signal }) ?? [],
      this.ctx.get('subagents')?.listDescendants(this.agent().session.id, signal) ?? [],
    ]);
  }

  private skillReferences(
    query: string,
    needle: string,
    skills: readonly {
      name: string;
      description: string;
      invocation: { userInvocable: boolean };
    }[]
  ): MentionOption[] {
    const wanted = !query.startsWith('agent:');
    const hits = skills.filter(
      (skill) =>
        wanted && skill.invocation.userInvocable && skill.name.toLowerCase().includes(needle)
    );
    return hits.map((skill) => ({
      value: '/' + skill.name,
      label: '@skill:' + skill.name,
      description: skill.description,
    }));
  }

  private subagentReferences(
    query: string,
    needle: string,
    children: readonly SubagentDescendantListEntry[]
  ): MentionOption[] {
    return children
      .filter(
        (child) =>
          !query.startsWith('skill:') &&
          child.kind === 'child' &&
          (child.path ?? child.id).toLowerCase().includes(needle)
      )
      .map((child) => ({
        value: '@' + (child.path ?? child.id),
        label: '@' + (child.path ?? child.id),
        description: 'Subagent · ' + (child.kind === 'child' ? child.activity : ''),
      }));
  }

  /** Resumable sessions, pinned first, excluding the connected one. */
  private async sessionChoices(): Promise<ChoiceSet> {
    const records = await this.sessions();
    const current = this.session()?.id;
    return {
      options: records
        .filter((record) => !record.archived && record.id !== current)
        .sort((a, b) => Number(b.pinned) - Number(a.pinned))
        .map((record) => ({
          value: record.id,
          label: (record.pinned ? '★ ' : '') + record.title,
          description: record.directory,
        })),
    };
  }

  /** Directories under the cwd, with the parent entry first. */
  private async directoryChoices(): Promise<ChoiceSet> {
    const entries = await readdir(await this.cd(), { withFileTypes: true });
    return {
      options: [
        { value: '..', label: '..', description: 'Parent directory' },
        ...entries
          .filter((entry) => entry.isDirectory())
          .map((entry) => ({ value: entry.name, label: entry.name })),
      ],
    };
  }

  /** The plan-mode switch: set the requested mode, then report the active one. */
  private modeChoices(value?: string): ChoiceSet {
    const agent = this.agent();
    const mode = this.ctx.get('planMode');
    if (!mode) throw new Error('Plan mode is unavailable.');
    if (value !== undefined) {
      if (value !== 'default' && value !== 'plan') throw new Error(`Unknown mode: ${value}.`);
      mode.set(agent, value === 'plan');
    }
    const state = mode.get(agent);
    return {
      current: (state.pending ?? state.active) ? 'plan' : 'default',
      options: [
        { value: 'default', label: 'Default', description: 'Normal coding mode' },
        { value: 'plan', label: 'Plan', description: 'Plan changes before implementation' },
      ],
    };
  }

  /** The permission preset catalog, with the requested preset applied first. */
  private permissionChoices(value?: string): ChoiceSet {
    const agent = this.agent();
    const presets = this.ctx.get('permissionPresets');
    if (!presets) throw new Error('Permission presets are unavailable.');
    if (value !== undefined) presets.set(agent.session, value);
    const catalog = presets.catalog();
    return {
      current: presets.current(agent.session),
      options: catalog.options.map(
        (option: { value: string; name: string; description: string }) => ({
          value: option.value,
          label: option.name,
          description: option.description,
        })
      ),
    };
  }
}
