/**
 * Panel openers — the overlay pickers and dialogs the TUI can show.
 *
 * Extracted from `ui.ts`. Every function receives the shared `ctx` object
 * (state + layout + methods) and reads `ctx.*`, so the orchestrator keeps
 * ownership of the state while the panel code lives on its own.
 */

import { SessionSelector } from "./session-selector.ts";
import { writeUiSettings } from "./settings-store.ts";
import { currentThemeName_ } from "./theme.ts";
import { toSessionRecords } from "./ui-helpers.ts";

/** Select a theme (built-in or user themes) with live preview. */
export function openThemePicker(ctx: any): void {
  void import("./components/theme-selector.ts").then(({ ThemeSelectorComponent }) => {
    const setting = ctx.themeController.getThemeSetting();
    // The setting is a "<light>/<dark>" pair exactly when auto-sync is on.
    const activePair =
      setting !== undefined && setting.indexOf("/") !== -1 ? setting.split("/") : undefined;
    const [light = "light", dark = "dark"] = activePair ?? [];
    const picker = new ThemeSelectorComponent(
      currentThemeName_(),
      (selection) => {
        ctx.dismissPanel();
        if (selection.includes("/")) {
          // Auto: persist the pair; the controller re-applies on every
          // terminal light/dark change from here on.
          ctx.persistThemeSetting(selection);
          ctx.add("Theme", `auto: ${selection.split("/").join(" / ")} (follows terminal)`);
          return;
        }
        const applied = ctx.themeController.setThemeSetting(selection);
        if (!applied.success) {
          ctx.add("Theme", `Cannot apply ${selection}: ${applied.error ?? "unknown error"}`);
          return;
        }
        ctx.persistThemeSetting(selection);
        ctx.add("Theme", selection);
      },
      () => {
        ctx.dismissPanel();
        // A preview must not outlive a cancelled pick.
        ctx.themeController.applyFromSettings();
      },
      (selection) => ctx.themeController.preview(selection),
      { light, dark, active: activePair !== undefined },
    );
    ctx.showPanel(picker);
  });
}

/** Scoped-models picker: enable/disable models for Ctrl+P cycling. */
export async function openScopedModelsPicker(ctx: any): Promise<void> {
  const { ScopedModelsSelectorComponent } = await import("./components/scoped-models-selector.ts");
  const { catalogModels } = await import("./model-catalog-runtime.ts");
  const authenticated = new Set<string>(
    ctx.runtime.authProviders().map((provider: any) => provider.value),
  );
  const models = catalogModels([...authenticated]);
  const picker = new ScopedModelsSelectorComponent(
    { allModels: models, enabledModelIds: null },
    {
      onChange: () => {},
      onPersist: (enabledIds: string[] | null) =>
        ctx.add(
          "Scoped Models",
          enabledIds === null ? "All models enabled" : `Enabled: ${enabledIds?.length ?? 0} models`,
        ),
      onCancel: ctx.dismissPanel,
    },
  );
  ctx.showPanel(picker);
}

/** Project trust selector: read and persist the directory trust decision. */
export async function openTrustSelector(ctx: any): Promise<void> {
  const { TrustSelectorComponent } = await import("./components/trust-selector.ts");
  const cwd = ctx.options.cwd;

  let savedDecision: { decision: boolean; path: string } | null = null;
  let projectTrusted = false;

  try {
    const workspaceRegistry = ctx.runtime.ctx.get("workspaceRegistry") as
      | { get: (cwd: string) => { trusted?: boolean } | undefined }
      | undefined;
    const workspace = workspaceRegistry?.get(cwd);
    if (workspace?.trusted !== undefined) {
      projectTrusted = workspace.trusted;
      savedDecision = { decision: workspace.trusted, path: cwd };
    }
  } catch {}

  const trustOptions = [
    {
      label: "Trust this project (allow local resources)",
      trusted: true,
      updates: true,
      savedPath: cwd,
    },
    { label: "Do not trust this project", trusted: false, updates: true, savedPath: cwd },
  ];

  const picker = new TrustSelectorComponent({
    cwd,
    trustOptions,
    savedDecision,
    projectTrusted,
    onSelect: (result) => {
      ctx.dismissPanel();
      try {
        const workspaceRegistry = ctx.runtime.ctx.get("workspaceRegistry") as
          | { set: (cwd: string, val: { trusted: boolean }) => void }
          | undefined;
        workspaceRegistry?.set(cwd, { trusted: result.trusted });
        ctx.add(
          "Trust",
          `Project ${result.trusted ? "trusted" : "untrusted"} (${result.updates ? "persisted" : "session-only"})`,
        );
      } catch (error) {
        ctx.add("Error", error instanceof Error ? error.message : String(error));
      }
    },
    onCancel: ctx.dismissPanel,
  });
  ctx.showPanel(picker);
}

/** Show/hide inline images selector. */
export async function openShowImagesSelector(ctx: any): Promise<void> {
  const { ShowImagesSelectorComponent } = await import("./components/show-images-selector.ts");
  const picker = new ShowImagesSelectorComponent(
    ctx.uiSettings.showImages ?? true,
    (show) => {
      ctx.dismissPanel();
      ctx.uiSettings.showImages = show;
      ctx.toolLog.imageSettings.showImages = show;
      writeUiSettings(ctx.uiSettings);
      ctx.add("Settings", `Show images: ${show ? "on" : "off"}`);
    },
    ctx.dismissPanel,
  );
  ctx.showPanel(picker);
}

/** Stepped settings submenu (additional settings groups). */
export async function openSettingsSubmenu(ctx: any): Promise<void> {
  const { SteppedSubmenu } = await import("./components/settings-submenu.ts");
  const steps = [
    {
      key: "editor",
      title: "Editor Settings",
      description: "Configure editor behavior",
      options: () => [
        {
          value: "editorPadding",
          label: "Editor padding",
          description: "Padding around editor text",
        },
        {
          value: "outputPadding",
          label: "Output padding",
          description: "Padding around output blocks",
        },
        {
          value: "autocompleteMaxVisible",
          label: "Autocomplete max visible",
          description: "Maximum items in autocomplete list",
        },
      ],
    },
    {
      key: "session",
      title: "Session Settings",
      description: "Configure session behavior",
      options: () => [
        {
          value: "doubleEscapeAction",
          label: "Double Escape action",
          description: "Action on double Escape press",
        },
        {
          value: "treeFilterMode",
          label: "Tree filter mode",
          description: "Default filter mode for session tree",
        },
      ],
    },
    {
      key: "display",
      title: "Display Settings",
      description: "Configure display behavior",
      options: () => [
        {
          value: "cacheMissNotices",
          label: "Cache miss notices",
          description: "Show notices when cache misses occur",
        },
        {
          value: "collapseChangelog",
          label: "Collapse changelog",
          description: "Collapse changelog entries by default",
        },
        { value: "quietStartup", label: "Quiet startup", description: "Suppress startup messages" },
      ],
    },
    {
      key: "advanced",
      title: "Advanced Settings",
      description: "Configure advanced options",
      options: () => [
        {
          value: "installTelemetry",
          label: "Install telemetry",
          description: "Enable installation telemetry",
        },
        {
          value: "defaultProjectTrust",
          label: "Default project trust",
          description: "Default trust level for projects",
        },
        {
          value: "terminalProgress",
          label: "Terminal progress (OSC 9;4)",
          description: "Show terminal progress indicator",
        },
      ],
    },
  ];
  const submenu = new SteppedSubmenu(
    steps,
    (context) => {
      ctx.add("Settings Submenu", `Completed: ${JSON.stringify(context)}`);
    },
    ctx.dismissPanel,
    { initialContext: {} },
  );
  ctx.showPanel(submenu);
}

/** Config selector — not yet wired (needs DSH settings integration). */
export async function openConfigSelector(ctx: any): Promise<void> {
  ctx.add("Config", "Config selector not yet wired - requires DSH settings integration");
}

/** Session tree selector — not yet wired (needs session tree data). */
export async function openTreeSelector(ctx: any): Promise<void> {
  if (!ctx.runtime.session) {
    ctx.add("Error", "No active session. Run /resume or start a new conversation.");
    return;
  }
  ctx.add("Tree", "Tree selector not yet wired - requires session tree data");
}

/** Import a session from a JSONL log — not yet wired. */
export async function openImportSession(ctx: any): Promise<void> {
  ctx.add("Import", "Session import not yet wired - requires JSONL file picker");
}

/** Reload extension resources — not yet wired. */
export async function reloadResources(ctx: any): Promise<void> {
  ctx.add("Reload", "Resource reload not yet wired - requires DSH extension system");
}

/** Model selector (Ctrl+L / /model). */
export async function pickModel(ctx: any): Promise<void> {
  const { pickModel } = await import("./model-picker.ts");
  return pickModel(ctx.modelPickerHost);
}

/** Model selector pre-scoped to one provider. */
export async function pickProviderModel(
  ctx: any,
  provider: string,
  sessionId?: string,
): Promise<void> {
  const { pickProviderModel } = await import("./model-picker.ts");
  return pickProviderModel(ctx.modelPickerHost, provider, sessionId);
}

/** Login flow (/login). */
export async function signIn(ctx: any, provider?: string): Promise<void> {
  const { signIn } = await import("./auth-flow.ts");
  return signIn(ctx.authHost, provider);
}

/** Logout flow (/logout). */
export async function signOut(ctx: any, provider?: string): Promise<void> {
  const { signOut } = await import("./auth-flow.ts");
  return signOut(ctx.authHost, provider);
}

/**
 * DSH-native session picker (resume/archive), shared by `/resume` and its
 * keybinding. Fills its items asynchronously and only while it is on screen.
 */
export function openSessionPicker(ctx: any): void {
  const selector = new SessionSelector({
    currentSessionId: ctx.runtime.session?.id,
    currentDirectory: ctx.options.cwd,
    canMultiDelete: true,
    onSelect: (id: string) => {
      ctx.dismissPanel();
      void ctx.runBusy(() => ctx.applyResume(id));
    },
    onCancel: () => ctx.dismissPanel(),
    onDeleteMultiple: async (ids: string[]) => {
      for (const id of ids) await ctx.runtime.manageSession(id, "archive");
      ctx.add("Sessions", `Archived ${ids.length} session${ids.length > 1 ? "s" : ""}`);
      void ctx.runtime.sessions().then((records: any[]) => {
        selector.setSessions(toSessionRecords(records, ctx.options.cwd));
        ctx.tui.requestRender();
      });
    },
    requestRender: () => ctx.tui.requestRender(),
  });
  ctx.showPanel(selector);
  selector.setLoading();
  void ctx.runtime
    .sessions()
    .then((records: any[]) => {
      selector.setSessions(toSessionRecords(records, ctx.options.cwd));
      ctx.tui.requestRender();
    })
    .catch((error: any) => {
      selector.setStatus(
        { type: "error", message: error instanceof Error ? error.message : String(error) },
        4000,
      );
    });
}

/** Session management picker (archive/restore/pin/unpin). */
export function openSessionActionPicker(ctx: any, sessionAction: string): void {
  const title = {
    archive: "Archive conversation",
    restore: "Restore conversation",
    pin: "Pin conversation",
    unpin: "Unpin conversation",
  }[sessionAction] as string;
  let records: any[] = [];
  const picker = ctx.select([], title, (id: string) => {
    void ctx.runBusy(async () => {
      await ctx.runtime.manageSession(id, sessionAction as any);
      if (sessionAction === "archive" && ctx.runtime.session?.id === id)
        await ctx.connect(ctx.route);
      const label = {
        archive: "Archived",
        restore: "Restored",
        pin: "Pinned",
        unpin: "Unpinned",
      }[sessionAction] as string;
      ctx.add(label, records.find((record: any) => record.id === id)?.title ?? id);
    });
  });
  picker.setLoading();
  void ctx.runtime
    .sessions()
    .then((next: any[]) => {
      records = next.filter((record: any) =>
        sessionAction === "restore"
          ? record.archived
          : !record.archived &&
            (sessionAction === "pin"
              ? !record.pinned
              : sessionAction === "unpin"
                ? record.pinned
                : true),
      );
      // `selecting` is true while a picker panel is open, so the items are
      // filled in only then; a dismissed picker is left untouched.
      if (!ctx.selecting) return;
      picker.setItems(
        records.map((record: any) => ({
          value: record.id,
          label: record.title,
          description: [record.id === ctx.runtime.session?.id ? "Current" : "", record.directory]
            .filter(Boolean)
            .join(" · "),
        })),
      );
      ctx.tui.requestRender();
    })
    .catch((error: any) => {
      if (ctx.selecting) ctx.dismissPanel();
      ctx.add("Error", error instanceof Error ? error.message : String(error));
    });
}
