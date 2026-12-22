/**
 * Component factories for the TUI, extracted from `ui.ts` so the orchestrator
 * and the wiring module can share them. Each factory builds one slice of the
 * UI shell (terminal, core components, editor, theme controller, tool log,
 * footer session, layout) and stays within the function-size limits.
 */

import {
  Container,
  ScrollView,
  VStack,
  type Component,
  type EditorTheme,
  type TuiAltScreen,
} from '@earendil-works/pi-tui';
import type { RuntimeOptions, SessionStats } from '../runtime/contract.ts';
import { createInteractiveTui } from './tui-renderer.ts';
import { selectionTheme } from './picker.ts';
import { SYSTEM_THEME, ThemeController, dim, readThemeSetting } from './theme.ts';
import { mermaidMode } from './ui-markdown.ts';
import {
  PromptEditor,
  QueueView,
  QueuedMessage,
  Transcript,
  editorBorder,
} from './presentation.ts';
import { HeaderComponent } from './components/header.ts';
import { StatusIndicatorContainer } from './components/status-container.ts';
import { ProgramStatusReporter } from './program-status.ts';
import { ProgramResumeReporter, createProgramResumeReporter } from './program-resume.ts';
import { FooterComponent } from './footer.ts';
import { type FooterDataProvider, createFooterDataProvider } from './footer-data-provider.ts';
import { ToolLog } from './tools.ts';
import { extensionWidgets, createExtensionWidgetContainer } from './extensions.ts';
import { safeRead, safeSessionId, safeLeafId } from './ui-helpers.ts';
import type { Runtime } from '../runtime/runtime.ts';
import type { FooterEntry, FooterSessionData } from './ui-types.ts';

import type { UiSettings } from './settings-store.ts';

// Constants for magic numbers
const DEFAULT_AUTOCOMPLETE_MAX_VISIBLE = 12;
const DEFAULT_IMAGE_WIDTH_CELLS = 40;

export interface CoreComponents {
  header: HeaderComponent;
  transcript: Transcript;
  queueView: QueueView;
  queue: { text: string; view: QueuedMessage }[];
  statusContainer: StatusIndicatorContainer;
  programStatus: ProgramStatusReporter;
  programResume: ProgramResumeReporter;
  footerDataProvider: FooterDataProvider;
  footerContainer: Container;
}

export interface UiLayout {
  scroll: ScrollView;
  history: Container;
  widgetsAbove: Component;
  widgetsBelow: Component;
}

export interface FooterHost {
  ensureFooter: () => FooterComponent;
  getFooter: () => FooterComponent | undefined;
}

export function createTui(uiSettings: UiSettings): {
  tui: TuiAltScreen;
  pasteFromClipboard: () => void;
} {
  let pasteFromClipboard: () => void = () => {};
  const tui = createInteractiveTui({
    tuiMode: 'fullscreen',
    mouse: true,
    onRightClickPaste: () => pasteFromClipboard(),
    showHardwareCursor: uiSettings.showHardwareCursor,
    fullscreenCopyOnSelect: uiSettings.fullscreenCopyOnSelect,
    fullscreenWheelScrollLines: uiSettings.fullscreenWheelScrollLines,
  }) as TuiAltScreen;
  return { tui, pasteFromClipboard };
}

export function createCoreComponents(
  tui: TuiAltScreen,
  options: RuntimeOptions & { cwd: string }
): CoreComponents {
  const header = new HeaderComponent();
  const transcript = new Transcript();
  const queueView = new QueueView();
  const queue: { text: string; view: QueuedMessage }[] = [];
  const statusContainer = new StatusIndicatorContainer(tui);
  const programStatus = new ProgramStatusReporter(tui);
  const programResume = createProgramResumeReporter(tui);
  const footerDataProvider = createFooterDataProvider(options.cwd);
  footerDataProvider.onBranchChange(() => tui.requestRender());
  const footerContainer = new Container();
  return {
    header,
    transcript,
    queueView,
    queue,
    statusContainer,
    programStatus,
    programResume,
    footerDataProvider,
    footerContainer,
  };
}

export function createEditor(
  tui: TuiAltScreen,
  uiSettings: UiSettings,
  pasteFromClipboard: () => void
): { editor: PromptEditor; editorTheme: EditorTheme } {
  const editorTheme: EditorTheme = {
    borderColor: editorBorder,
    selectList: { ...selectionTheme, noMatch: dim },
  };
  const editor = new PromptEditor(tui, editorTheme, {
    autocompleteMaxVisible: uiSettings.autocompleteMaxVisible ?? DEFAULT_AUTOCOMPLETE_MAX_VISIBLE,
    ...(uiSettings.editorPaddingX === undefined ? {} : { paddingX: uiSettings.editorPaddingX }),
  });
  editor.onPasteImage = pasteFromClipboard;
  return { editor, editorTheme };
}

export function createThemeControllerInstance(
  tui: TuiAltScreen,
  uiSettings: UiSettings,
  themeSetting: string | undefined
): ThemeController {
  mermaidMode.current = uiSettings.mermaidMode;
  const themeController = new ThemeController(tui, {
    getSettingsManager: () => ({ getThemeSetting: () => themeSetting }),
    showError: (_msg: string) => {
      /* add('Error', _msg) */
    },
    onChanged: () => tui.requestRender(),
    initialThemeSetting: themeSetting,
  });
  if (themeSetting === SYSTEM_THEME) {
    void themeController.applyTerminalScheme();
    tui.setTerminalColorSchemeNotifications(true);
    tui.onTerminalColorSchemeChange(() => {
      if (readThemeSetting() === SYSTEM_THEME) void themeController.applyTerminalScheme();
    });
  }
  return themeController;
}

export function createToolLogInstance(uiSettings: UiSettings): ToolLog {
  const toolLog = new ToolLog();
  toolLog.imageSettings = {
    showImages: uiSettings.showImages ?? true,
    blockImages: uiSettings.blockImages ?? false,
    autoResizeImages: uiSettings.autoResizeImages ?? true,
    imageWidthCells: uiSettings.imageWidthCells ?? DEFAULT_IMAGE_WIDTH_CELLS,
  };
  return toolLog;
}

export function createFooterSessionHelper(
  options: RuntimeOptions & { cwd: string },
  runtime: Runtime,
  st: { stats: SessionStats | undefined }
): () => FooterSessionData {
  const footerUsageEntries = (): FooterEntry[] => {
    const totals = st.stats?.totals;
    if (totals === undefined) return [];
    return [
      {
        type: 'usage',
        usage: {
          input: totals.uncachedInputTokens,
          output: totals.outputTokens,
          cacheRead: totals.cacheReadTokens,
          cacheWrite: totals.cacheWriteTokens,
        },
      },
    ];
  };
  return () => ({
    sessionManager: {
      getCwd: () => options.cwd,
      getSessionId: () => safeSessionId(runtime),
      getLeafId: () => safeLeafId(runtime),
      getEntryCount: () => (st.stats?.totals === undefined ? 0 : 1),
      getSessionName: () => undefined,
      getEntries: () => footerUsageEntries(),
    },
    routedModel: safeRead(runtime, () => runtime.routedModel),
    model: safeRead(runtime, () => {
      const selection = runtime.selection();
      return selection === undefined
        ? undefined
        : {
            provider: selection.provider,
            id: selection.model,
            contextWindow: runtime.contextUsage?.contextWindow,
          };
    }),
    thinkingLevel: safeRead(runtime, () => runtime.thinkingLevel),
    autoCompactionEnabled: true,
    getContextUsage: () => safeRead(runtime, () => runtime.contextUsage),
    limits: st.stats?.limits,
  });
}

export function createFooterHost(
  footerSession: () => FooterSessionData,
  footerDataProvider: FooterDataProvider,
  footerContainer: Container
): FooterHost {
  let footer: FooterComponent | undefined;
  const ensureFooter = (): FooterComponent => {
    if (footer === undefined) {
      footer = new FooterComponent({ session: footerSession(), footerData: footerDataProvider });
      footerContainer.addChild(footer);
    }
    return footer;
  };
  return { ensureFooter, getFooter: () => footer };
}

export function createLayout(
  tui: TuiAltScreen,
  header: HeaderComponent,
  transcript: Transcript,
  queueView: QueueView,
  statusContainer: StatusIndicatorContainer,
  editor: PromptEditor,
  footerContainer: Container
): UiLayout {
  const history = new Container();
  history.addChild(header);
  history.addChild(transcript);
  history.addChild(queueView);
  const scroll = new ScrollView(history, {
    primary: true,
    follow: 'end',
    scrollbar: 'auto',
  });
  const widgetsAbove = createExtensionWidgetContainer(extensionWidgets, 'above');
  const widgetsBelow = createExtensionWidgetContainer(extensionWidgets, 'below');
  tui.setLayoutRoot(
    new VStack([
      { component: scroll, basis: 0, grow: 1, minSize: 1 },
      { component: statusContainer, shrink: 0 },
      { component: widgetsAbove, shrink: 0 },
      { component: editor, shrink: 0 },
      { component: widgetsBelow, shrink: 0 },
      { component: footerContainer, shrink: 0 },
    ])
  );
  tui.setFocus(editor);
  return { scroll, history, widgetsAbove, widgetsBelow };
}
