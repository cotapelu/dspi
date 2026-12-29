/**
 * Initial UI state factory, extracted from `ui.ts` so the orchestrator stays
 * under the function-size limits. The state shape lives in `ui-types.ts`
 * (`UIState`); this module only supplies the defaults.
 */

import type { AdmittedPromptContentPart, Route, SessionStats } from '../runtime/contract.ts';
import { commandMenu } from './commands.ts';
import { ToolLog } from './tools.ts';
import { AssistantMessageComponent } from './components/assistant-message.ts';
import { readThemeSetting } from './theme/theme.ts';
import type { UIState } from './ui-types.ts';
import type { UiSettings } from './settings-store.ts';

export interface RunUIInitial {
  provider: string;
  model?: string;
  resume?: string;
  resumeDirectory?: string;
  resumeArgs?: string[];
}

export function createInitialState(
  initial: RunUIInitial,
  uiSettings: UiSettings,
  toolLog: ToolLog
): UIState {
  return {
    toolLog,
    route: { provider: initial.provider, model: initial.model },
    resume: initial.resume,
    resumeDirectory: initial.resumeDirectory,
    commands: commandMenu(),
    stats: undefined as SessionStats | undefined,
    pendingFiles: [] as AdmittedPromptContentPart[],
    liveAssistant: undefined as AssistantMessageComponent | undefined,
    hideThinkingBlock: uiSettings.hideThinkingBlock ?? false,
    busyDepth: 0,
    starting: false,
    startupFailed: false,
    checkingAuth: false,
    blockedPrompt: undefined as string | undefined,
    announcedAuth: new Set<string>(),
    running: false,
    closing: false,
    stopping: false,
    ctrlCPending: false,
    submittingQueued: false,
    continuationId: undefined as string | undefined,
    pendingStartupConnection: undefined as { route: Route; sessionId?: string } | undefined,
    decision: undefined as ((value: string | null) => void) | undefined,
    askQueue: [] as UIState['askQueue'],
    selecting: false,
    overlayHandles: [],
    overlayPanels: [],
    bashContext: '',
    uiSettings,
    themeSetting: readThemeSetting(),
    lastAssistant: undefined as string | undefined,
    gndspOn: false,
    gndspTimer: undefined as ReturnType<typeof setTimeout> | undefined,
  };
}
