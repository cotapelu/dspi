import { Container, Text, Spacer } from '@earendil-works/pi-tui';
import { theme, accent, dim } from '../theme.ts';
import { DynamicBorder } from './dynamic-border.ts';

export interface LoadedResourcesOptions {
  skills: SkillSummary[];
  prompts: PromptSummary[];
  themes: ThemeSummary[];
  extensions: ExtensionSummary[];
  contextFiles: string[];
  diagnostics: Diagnostic[];
  expansionState: boolean;
}

export interface SkillSummary {
  name: string;
  description: string;
  invocations: string[];
}

export interface PromptSummary {
  name: string;
  description: string;
}

export interface ThemeSummary {
  name: string;
  path: string;
  isDefault: boolean;
}

export interface ExtensionSummary {
  name: string;
  version: string;
  description: string;
}

export interface Diagnostic {
  level: 'info' | 'warning' | 'error';
  message: string;
  source: string;
}

export class LoadedResourcesComponent extends Container {
  readonly capturesViewportInput = true;
  private expansionState: boolean;
  private skills: SkillSummary[];
  private prompts: PromptSummary[];
  private themes: ThemeSummary[];
  private extensions: ExtensionSummary[];
  private contextFiles: string[];
  private diagnostics: Diagnostic[];
  private _focused = false;

  constructor(options: LoadedResourcesOptions) {
    super();
    this.expansionState = options.expansionState;
    this.skills = options.skills;
    this.prompts = options.prompts;
    this.themes = options.themes;
    this.extensions = options.extensions;
    this.contextFiles = options.contextFiles;
    this.diagnostics = options.diagnostics;
    this.rebuild();
  }

  get focused(): boolean {
    return this._focused;
  }

  set focused(value: boolean) {
    this._focused = value;
  }

  setExpanded(expanded: boolean): void {
    this.expansionState = expanded;
    this.rebuild();
  }

  private rebuild(): void {
    this.clear();
    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s) => theme.fg('accent', s)));
    this.addChild(new Spacer(1));

    if (!this.expansionState) {
      this.renderCollapsed();
    } else {
      this.renderExpanded();
    }

    this.addChild(new Spacer(1));
    this.addChild(new DynamicBorder((s) => theme.fg('accent', s)));
  }

  private renderCollapsed(): void {
    this.addChild(new Text(accent('Loaded Resources (collapsed)'), 0, 0));
    this.addChild(new Spacer(1));
    const counts = buildResourceCounts(
      this.skills,
      this.prompts,
      this.themes,
      this.extensions,
      this.contextFiles,
      this.diagnostics,
    );
    this.addChild(new Text(dim(counts || 'No resources loaded'), 0, 0));
    this.addChild(new Spacer(1));
    this.addChild(new Text(dim('Press Enter/Space to expand'), 0, 0));
  }

  private renderExpanded(): void {
    this.addChild(new Text(accent('Loaded Resources'), 0, 0));
    this.addChild(new Spacer(1));

    this.renderSkills();
    this.renderPrompts();
    this.renderThemes();
    this.renderExtensions();
    this.renderContextFiles();
    this.renderDiagnostics();
  }

  private renderSkills(): void {
    if (this.skills.length === 0) return;
    this.addChild(new Text(accent(`Skills (${this.skills.length})`), 0, 0));
    this.addChild(new Spacer(1));
    for (const skill of this.skills) {
      this.addChild(new Text(`  ${skill.name}: ${skill.description}`, 0, 0));
      if (skill.invocations.length > 0) {
        this.addChild(
          new Text(`    ${dim('Invocations:')} ${skill.invocations.join(', ')}`, 0, 0)
        );
      }
    }
    this.addChild(new Spacer(1));
  }

  private renderPrompts(): void {
    if (this.prompts.length === 0) return;
    this.addChild(new Text(accent(`Prompts (${this.prompts.length})`), 0, 0));
    this.addChild(new Spacer(1));
    for (const prompt of this.prompts) {
      this.addChild(new Text(`  ${prompt.name}: ${prompt.description}`, 0, 0));
    }
    this.addChild(new Spacer(1));
  }

  private renderThemes(): void {
    if (this.themes.length === 0) return;
    this.addChild(new Text(accent(`Themes (${this.themes.length})`), 0, 0));
    this.addChild(new Spacer(1));
    for (const t of this.themes) {
      const marker = t.isDefault ? ' (default)' : '';
      this.addChild(new Text(`  ${t.name}${marker} ${dim(t.path)}`, 0, 0));
    }
    this.addChild(new Spacer(1));
  }

  private renderExtensions(): void {
    if (this.extensions.length === 0) return;
    this.addChild(new Text(accent(`Extensions (${this.extensions.length})`), 0, 0));
    this.addChild(new Spacer(1));
    for (const ext of this.extensions) {
      this.addChild(new Text(`  ${ext.name} v${ext.version}: ${ext.description}`, 0, 0));
    }
    this.addChild(new Spacer(1));
  }

  private renderContextFiles(): void {
    if (this.contextFiles.length === 0) return;
    this.addChild(new Text(accent(`Context Files (${this.contextFiles.length})`), 0, 0));
    this.addChild(new Spacer(1));
    for (const file of this.contextFiles.slice(0, 10)) {
      this.addChild(new Text(`  ${file}`, 0, 0));
    }
    if (this.contextFiles.length > 10) {
      this.addChild(new Text(`  ... and ${this.contextFiles.length - 10} more`, 0, 0));
    }
    this.addChild(new Spacer(1));
  }

  private renderDiagnostics(): void {
    if (this.diagnostics.length === 0) return;
    this.addChild(new Text(accent(`Diagnostics (${this.diagnostics.length})`), 0, 0));
    this.addChild(new Spacer(1));
    for (const diag of this.diagnostics) {
      this.addChild(this.renderDiagnosticRow(diag));
    }
    this.addChild(new Spacer(1));
  }

  private renderDiagnosticRow(diag: Diagnostic): Text {
    const color =
      diag.level === 'error' ? 'error' : diag.level === 'warning' ? 'warning' : 'muted';
    return new Text(
      `  [${theme.fg(color, diag.level.toUpperCase())}] ${diag.message} ${dim(`(${diag.source})`)}`,
      0,
      0
    );
  }
}

function buildResourceCounts(
  skills: SkillSummary[],
  prompts: PromptSummary[],
  themes: ThemeSummary[],
  extensions: ExtensionSummary[],
  contextFiles: string[],
  diagnostics: Diagnostic[],
): string {
  return [
    skills.length > 0 ? `${skills.length} skills` : null,
    prompts.length > 0 ? `${prompts.length} prompts` : null,
    themes.length > 0 ? `${themes.length} themes` : null,
    extensions.length > 0 ? `${extensions.length} extensions` : null,
    contextFiles.length > 0 ? `${contextFiles.length} context files` : null,
    diagnostics.length > 0 ? `${diagnostics.length} diagnostics` : null,
  ]
    .filter(Boolean)
    .join(', ');
}
