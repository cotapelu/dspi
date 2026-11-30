import { normalizeProvider } from "../runtime/provider.ts";

import { reportBug } from "./bug-report.ts";

import { generateShareLink } from "./session-share.ts";

import { parseBashMode } from "./bash-mode.ts";

/**
 * Slash command handlers - extracted from editor.onSubmit in ui.ts.
 * Returns { handled: boolean; shouldReturn: boolean }
 * - handled: true if command was recognized
 * - shouldReturn: true if processing should stop after this command
 */
export async function handleSlashCommand(
  ctx: any,
  text: string,
): Promise<{ handled: boolean; shouldReturn: boolean }> {
  const trimmed = text.trim();

  // Bash mode
  const bashIntent = parseBashMode(trimmed);
  if (bashIntent !== undefined) {
    ctx.editor.addToHistory(trimmed);
    if (ctx.editor.getText() === trimmed) ctx.editor.setText("");
    ctx.add("You", trimmed);
    void ctx.runBash(bashIntent);
    return { handled: true, shouldReturn: true };
  }

  // Commands that can run during a turn
  if (ctx.running && !canRunDuringTurn(trimmed)) {
    if (shouldQueueDuringTurn(trimmed)) {
      ctx.enqueue(trimmed);
      return { handled: true, shouldReturn: true };
    }
    ctx.add("Error", "A response is running. Press Esc or Ctrl+C to stop it.");
    return { handled: true, shouldReturn: true };
  }

  // Pending startup connection
  if (
    ctx.pendingStartupConnection &&
    !ctx.runtime.session &&
    !/^\/(?:model|new|clear|quit)(?:\s|$)/.test(trimmed)
  ) {
    const pending = ctx.pendingStartupConnection;
    void ctx.connect(pending.route, { sessionId: pending.sessionId, startup: true }).then(() => {
      if (!ctx.closing && ctx.runtime.session) ctx.editor.onSubmit?.(trimmed);
    });
    return { handled: true, shouldReturn: true };
  }

  // Authentication check for non-commands
  if (!trimmed.startsWith("/") && ctx.runtime.session) {
    if (ctx.checkingAuth) return { handled: true, shouldReturn: true };
    const provider = ctx.runtime.selection()?.provider ?? ctx.route.provider;
    ctx.checkingAuth = true;
    let source: any = { kind: "unknown", label: "Provider-managed credentials" };
    try {
      source = await ctx.runtime.credentialSource(provider);
    } catch (error) {
      if (!ctx.closing) ctx.add("Error", error instanceof Error ? error.message : String(error));
    } finally {
      ctx.checkingAuth = false;
    }
    if (ctx.closing) return { handled: true, shouldReturn: true };
    if (source.kind === "none") {
      const draft = ctx.editor.getText();
      if (ctx.editor.getText() === draft) {
        ctx.editor.addToHistory(trimmed);
        ctx.editor.setText("");
        ctx.blockedPrompt = trimmed;
      } else ctx.blockedPrompt = undefined;
      ctx.add("Error", `Not logged in to ${provider}. Run /login ${provider}.`);
      ctx.update();
      return { handled: true, shouldReturn: true };
    }
    ctx.announceCredentialSource(provider, source);
    ctx.blockedPrompt = undefined;
  }

  // Simple commands
  if (trimmed === "/clear") {
    void ctx.startNewConversation(true);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/quit") {
    void ctx.stop();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/bug") {
    void (async () => {
      const url = await reportBug(ctx.runtime, ctx.options, "");
      ctx.add("Bug Report", `Opened GitHub issue: ${url}`);
    })();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/share") {
    void (async () => {
      const url = await generateShareLink(ctx.runtime, ctx.options);
      ctx.add("Share", `Session share link: ${url}`);
    })();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/changelog") {
    const { showChangelog } = await import("./show-changelog.ts");
    showChangelog(ctx.tui, ctx.showPanel, ctx.dismissPanel);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/debug") {
    const width = ctx.tui.terminal.columns;
    const allLines = ctx.tui.render(width);
    const debugText = [
      `Debug output at ${new Date().toISOString()}`,
      `Terminal: ${width}x${ctx.tui.terminal.rows}`,
      `Total lines: ${allLines.length}`,
      "",
      ...allLines.map((line: string, idx: number) => `[${idx}] ${line}`),
    ].join("\n");
    ctx.add("Debug", `Debug log: ${allLines.length} lines rendered`);
    console.log(debugText);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/copy") {
    void ctx.copyLastMessage();
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/name" || trimmed.startsWith("/name ")) {
    const title = trimmed.slice(6).trim() || (await ctx.ask("New session title (Esc to cancel)"));
    if (title !== null) {
      void ctx.runBusy(async () => {
        const id = ctx.runtime.session?.id;
        if (id) ctx.add("Renamed", await ctx.runtime.renameSession(id, title));
      });
    }
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/hotkeys") {
    const lines = [
      "Keyboard Shortcuts",
      "",
      "Navigation:",
      "  Up/Down/Left/Right  Move cursor",
      "  Ctrl+Left/Right  Move by word",
      "  Home/End  Start/end of line",
      "  PgUp/PgDn  Page up/down",
      "",
      "Editing:",
      "  Enter  Send message",
      "  Shift+Enter  New line",
      "  Ctrl+W  Delete word backward",
      "  Ctrl+Delete  Delete word forward",
      "  Ctrl+U  Delete to line start",
      "  Ctrl+K  Delete to line end",
      "  Ctrl+Y  Paste deleted text",
      "  Ctrl+_  Undo",
      "",
      "App:",
      "  Esc  Cancel/abort",
      "  Ctrl+C  Clear editor (first) / exit (second)",
      "  Ctrl+D  Exit (when empty)",
      "  Ctrl+Z  Suspend to background",
      "  Shift+Tab  Cycle thinking level",
      "  Ctrl+P / Shift+Ctrl+P  Cycle models",
      "  Ctrl+L  Open model selector",
      "  Ctrl+O  Toggle tool output",
      "  Ctrl+T  Toggle thinking blocks",
      "  Ctrl+G  External editor",
      "  Ctrl+X  Copy last message",
      "  Alt+Enter  Queue follow-up",
      "  Alt+Up  Restore queued messages",
      "  Ctrl+V  Paste from clipboard",
      "  /  Slash commands",
      "  !  Run bash command",
      "  !!  Run bash command (excluded from context)",
    ];
    ctx.add("Hotkeys", lines.join("\n"));
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/clone") {
    const leafId = ctx.runtime.session?.id;
    if (!leafId) {
      ctx.add("Error", "Nothing to clone yet.");
      return { handled: true, shouldReturn: true };
    }
    void ctx.runBusy(async () => {
      const points = ctx.runtime.forkPoints();
      const childId = await ctx.runtime.forkSession(Number(points.at(-1)?.value ?? 0));
      await ctx.connect(ctx.route as any, { sessionId: childId });
      ctx.add("Cloned", childId);
    });
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/settings") {
    const { SettingsSelectorComponent } = await import("./settings-selector.ts");
    const settings = new SettingsSelectorComponent(ctx.tui, {
      currentTheme: (await import("./theme.ts")).currentThemeName_(),
      confirmExit: ctx.uiSettings.confirmExit,
      mermaidMode: ctx.uiSettings.mermaidMode,
      onToggle: (key, value) => {
        if (key === "confirmExit") {
          ctx.uiSettings.confirmExit = value;
          void import("./settings-store.ts").then(({ writeUiSettings }) =>
            writeUiSettings(ctx.uiSettings),
          );
          ctx.add("Settings", `Confirm on exit: ${value ? "on" : "off"}`);
        } else if (key === "autoResizeImages") {
          ctx.uiSettings.autoResizeImages = value;
          ctx.toolLog.imageSettings.autoResizeImages = value;
          void import("./settings-store.ts").then(({ writeUiSettings }) =>
            writeUiSettings(ctx.uiSettings),
          );
          ctx.add("Settings", `Auto-resize images: ${value ? "on" : "off"}`);
        } else if (key === "blockImages") {
          ctx.uiSettings.blockImages = value;
          ctx.toolLog.imageSettings.blockImages = value;
          void import("./settings-store.ts").then(({ writeUiSettings }) =>
            writeUiSettings(ctx.uiSettings),
          );
          ctx.add("Settings", `Block images: ${value ? "on" : "off"}`);
        }
      },
      onSelect: (key, value) => {
        if (key === "mermaidMode") {
          ctx.uiSettings.mermaidMode = value as any;
          ctx.mermaidMode = value as any;
          void import("./settings-store.ts").then(({ writeUiSettings }) =>
            writeUiSettings(ctx.uiSettings),
          );
          ctx.add("Settings", `Mermaid diagrams: ${value}`);
        } else if (key === "showImages") {
          ctx.uiSettings.showImages = value === "true";
          void import("./settings-store.ts").then(({ writeUiSettings }) =>
            writeUiSettings(ctx.uiSettings),
          );
          ctx.add("Settings", `Show images: ${value}`);
        } else if (key === "imageWidthCells") {
          ctx.uiSettings.imageWidthCells = parseInt(value, 10) || 40;
          ctx.toolLog.imageSettings.imageWidthCells = ctx.uiSettings.imageWidthCells;
          void import("./settings-store.ts").then(({ writeUiSettings }) =>
            writeUiSettings(ctx.uiSettings),
          );
          ctx.add("Settings", `Image width: ${ctx.uiSettings.imageWidthCells} cells`);
        }
      },
    });
    (settings as any).onActivate = (key: string) => {
      if (key === "theme") {
        const { openThemePicker } = require("./ui-panels.ts");
        openThemePicker(ctx);
        return true;
      }
      if (key === "submenu") {
        void require("./ui-panels.ts").openSettingsSubmenu(ctx);
        return true;
      }
      if (key === "showImages") {
        const { openShowImagesSelector } = require("./ui-panels.ts");
        openShowImagesSelector(ctx);
        return true;
      }
      return false;
    };
    (settings as any).onCancel = ctx.dismissPanel;
    (settings as any).onActivate = (key: string) => {
      if (key === "theme") {
        const { openThemePicker } = require("./ui-panels.ts");
        openThemePicker(ctx);
        return true;
      }
      if (key === "submenu") {
        void require("./ui-panels.ts").openSettingsSubmenu(ctx);
        return true;
      }
      if (key === "showImages") {
        const { openShowImagesSelector } = require("./ui-panels.ts");
        openShowImagesSelector(ctx);
        return true;
      }
    };
    ctx.showPanel(settings);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/scoped-models") {
    (await import("./ui-panels.ts")).openScopedModelsPicker(ctx);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/config") {
    (await import("./ui-panels.ts")).openConfigSelector(ctx);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/tree") {
    (await import("./ui-panels.ts")).openTreeSelector(ctx);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/trust") {
    (await import("./ui-panels.ts")).openTrustSelector(ctx);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/import") {
    (await import("./ui-panels.ts")).openImportSession(ctx);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/reload") {
    (await import("./ui-panels.ts")).reloadResources(ctx);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/model") {
    (await import("./ui-panels.ts")).pickModel(ctx);
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/new") {
    void (await import("./ui-lifecycle.ts")).startNewConversation(ctx, false);
    return { handled: true, shouldReturn: true };
  }
  const authCommand = /^\/(login|logout)(?:\s+(.*))?$/.exec(trimmed);
  if (authCommand) {
    const action = authCommand[1] as "login" | "logout";
    const argument = authCommand[2]?.trim();
    if (argument && /\s/.test(argument)) {
      ctx.add("Error", `Usage: /${action} [provider]`);
      return { handled: true, shouldReturn: true };
    }
    const provider = argument ? normalizeProvider(argument) : undefined;
    if (provider !== undefined) {
      const available = ctx.runtime.authProviders();
      if (!available.some((item: any) => item.value === provider)) {
        ctx.add(
          "Error",
          `Unknown provider: ${provider}. Choose from: ${available.map((item: any) => item.value).join(", ")}.`,
        );
        return { handled: true, shouldReturn: true };
      }
    }
    if (action === "login") (await import("./ui-panels.ts")).signIn(ctx, provider);
    else (await import("./ui-panels.ts")).signOut(ctx, provider);
    return { handled: true, shouldReturn: true };
  }
  if (!ctx.runtime.session) {
    ctx.add("Error", "No model selected. Run /model.");
    return { handled: true, shouldReturn: true };
  }
  const renameCommand = /^\/rename(?:\s+([\s\S]*))?$/.exec(trimmed);
  if (renameCommand) {
    const id = ctx.runtime.session.id;
    void ctx.runBusy(async () => {
      const title =
        renameCommand[1]?.trim() || (await ctx.ask("New session title (Esc to cancel)"));
      if (title !== null) ctx.add("Renamed", await ctx.runtime.renameSession(id, title));
    });
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/fork") {
    const points = ctx.runtime.forkPoints().reverse();
    if (!points.length) {
      ctx.add("Error", "No completed turns to fork from.");
      return { handled: true, shouldReturn: true };
    }
    const messages = points.map((p: any) => ({
      id: p.value,
      text: p.description || p.label,
    }));
    const { UserMessageSelectorComponent } = await import("./components/user-message-selector.ts");
    const picker = new UserMessageSelectorComponent(
      messages,
      (id: string) => {
        void ctx.runBusy(async () => {
          const childId = await ctx.runtime.forkSession(Number(id));
          await ctx.connect(ctx.route as any, { sessionId: childId });
          ctx.add("Forked", childId);
        });
      },
      ctx.dismissPanel,
    );
    ctx.showPanel(picker);
    return { handled: true, shouldReturn: true };
  }
  const sessionAction = /^\/(archive|restore|pin|unpin)$/.exec(trimmed)?.[1] as
    | "archive"
    | "restore"
    | "pin"
    | "unpin"
    | undefined;
  if (sessionAction) {
    const { openSessionActionPicker } = await import("./ui-panels.ts");
    openSessionActionPicker(ctx, sessionAction);
    return { handled: true, shouldReturn: true };
  }
  const jobCommand = /^\/(ps|stop)(?:\s+(\S+))?$/.exec(trimmed);
  if (jobCommand) {
    const stopping = jobCommand[1] === "stop";
    const perform = async (id: string) => {
      const result = await ctx.runtime.job(id, stopping);
      const text = typeof result === "string" ? result : (result?.text ?? "");
      if (stopping) ctx.add("Job", `${id} · ${text || "stopped"}`);
      else {
        ctx.transcript.addChild(
          new (await import("@earendil-works/pi-tui")).Text(
            (await import("./theme.ts")).safeText(text),
            2,
            1,
          ),
        );
        ctx.tui.requestRender();
      }
    };
    const handleError = (error: unknown) =>
      ctx.add("Error", error instanceof Error ? error.message : String(error));
    if (jobCommand[2]) void perform(jobCommand[2]).catch(handleError);
    else {
      // SearchPicker imported below
      const picker = new (await import("./picker.ts")).SearchPicker(
        [],
        stopping ? "Stop job" : "Background jobs",
        Math.max(1, Math.min(6, ctx.tui.terminal.rows - 10)),
        undefined,
        true,
      );
      picker.onSelect = (id) => {
        void perform(id).catch(handleError);
      };
      picker.setLoading();
      void ctx.runtime
        .jobs()
        .then((jobs: any[]) => {
          if (!ctx.selecting) return;
          picker.setItems(
            jobs
              .filter(
                (job: any) => !stopping || job.status === "running" || job.status === "stopping",
              )
              .map((job: any) => ({
                value: job.id,
                label: job.label,
                description: `${job.status} · ${job.id}${job.progress ? " · " + job.progress : ""}`,
              })),
          );
          ctx.tui.requestRender();
        })
        .catch((error: any) => {
          if (ctx.selecting) ctx.dismissPanel();
          handleError(error);
        });
    }
    return { handled: true, shouldReturn: true };
  }
  const choiceCommand = /^\/(resume|cd)(?:\s+(.*))?$/.exec(trimmed);
  if (choiceCommand) {
    const name = choiceCommand[1];
    const argument = choiceCommand[2]?.trim();
    const kind = name === "resume" ? "sessions" : "directories";
    const apply = async (value: string) => {
      if (name === "resume") return ctx.applyResume(value);
      ctx.options.cwd = await ctx.runtime.cd(value);
      ctx.setAutocomplete();
      ctx.add("Directory", ctx.options.cwd);
    };
    void ctx.runBusy(async () => {
      if (argument) await apply(argument);
      else if (name === "resume") {
        const { openSessionPicker } = await import("./ui-panels.ts");
        openSessionPicker(ctx);
      } else {
        // SearchPicker imported below
        const picker = new (await import("./picker.ts")).SearchPicker(
          [],
          "Directories",
          Math.max(1, Math.min(6, ctx.tui.terminal.rows - 10)),
          undefined,
          true,
        );
        picker.onSelect = (value) => {
          void ctx.runBusy(() => apply(value));
        };
        picker.setLoading();
        try {
          const choices = await ctx.runtime.choices(kind);
          if (ctx.selecting) picker.setItems(choices.options, choices.current);
        } catch (error) {
          if (ctx.selecting) ctx.dismissPanel();
          throw error;
        }
      }
    });
    return { handled: true, shouldReturn: true };
  }
  if (ctx.runtime.authFailed && trimmed.startsWith("/") && trimmed !== "/status") {
    ctx.add("Error", "Login failed. Run /login.");
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/session") {
    ctx.add("Session", ctx.runtime.session?.id ?? "No active session.");
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/status") {
    ctx.busy = true;
    ctx.update();
    let panel: any = undefined;
    const showSnapshot = (next: any) => {
      if (ctx.closing) return;
      ctx.stats = next;
      if (panel) panel.updateStats(next);
      else {
        const { StatusPanel } = require("./presentation.ts");
        panel = new StatusPanel(next);
        ctx.transcript.addChild(panel);
      }
      ctx.tui.requestRender();
    };
    void ctx.runtime
      .stats(!ctx.running, showSnapshot)
      .then(showSnapshot)
      .catch((error: any) => {
        if (panel) ctx.transcript.removeChild(panel);
        ctx.stats = undefined;
        ctx.add("Error", error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        ctx.busy = false;
        ctx.update();
      });
    return { handled: true, shouldReturn: true };
  }
  if (/^\/file(?:\s|$)/.test(trimmed)) {
    const path = trimmed.slice(5).trim();
    if (!path) {
      ctx.add("File", "Usage: /file <path> · /file clear");
      return { handled: true, shouldReturn: true };
    }
    if (path === "clear") {
      ctx.pendingFiles = [];
      ctx.add("File", "Attachments cleared.");
      return { handled: true, shouldReturn: true };
    }
    void ctx.runBusy(async () => {
      ctx.pendingFiles.push(await ctx.runtime.attach(path));
      ctx.add("Attached", path);
    }, "Error");
    return { handled: true, shouldReturn: true };
  }
  if (trimmed === "/dsh") {
    ctx.add("dsh", "Usage: /dsh <command> [arguments]");
    return { handled: true, shouldReturn: true };
  }
  if (trimmed.startsWith("/dsh ")) {
    const newText = "/" + trimmed.slice(5).trimStart().replace(/^\//, "");
    return ctx.handleSlashCommand(newText);
  }

  return { handled: false, shouldReturn: false };
}

function canRunDuringTurn(text: string) {
  return (
    /^\/plan(?:\s+off)?$/.test(text.trim()) ||
    /^\/(?:status|session|ps|stop|effort|permission|cd|file|quit|model)(?:\s|$)/.test(text.trim())
  );
}

function shouldQueueDuringTurn(text: string) {
  return Boolean(text.trim()) && !/^\s*\//.test(text) && !canRunDuringTurn(text);
}
