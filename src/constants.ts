/**
 * Centralized constants for lazydsh.
 * Replaces magic numbers scattered across the codebase.
 */

// ============================================================================
// Timeouts & Delays (ms)
// ============================================================================

/** Default timeout for plugin activation */
export const PLUGIN_ACTIVATION_TIMEOUT_MS = 5_000;

/** Default timeout for waiting for runtime services */
export const RUNTIME_SERVICES_TIMEOUT_MS = 15_000;

/** Default idle timeout for response bodies */
export const IDLE_TIMEOUT_MS = 30_000;

/** Default turn timeout for OpenCode */
export const TURN_TIMEOUT_MS = 30_000;

/** Delay for filter debouncing (model selector, session selector) */
export const FILTER_DEBOUNCE_MS = 80;

/** Delay for refresh throttling (model selector) */
export const REFRESH_THROTTLE_MS = 15_000;

/** Delay for auto-cancel timer (user message selector) */
export const AUTO_CANCEL_MS = 100;

/** Delay for countdown timer updates */
export const COUNTDOWN_UPDATE_MS = 1_000;

/** Delay for provider brand animation */
export const BRAND_ANIMATION_PERIOD_MS = 2_400;

/** Delay for goal mode continuation check */
export const GOAL_CONTINUATION_DELAY_MS = 100;

/** Delay for loop mode iteration */
export const LOOP_ITERATION_DELAY_MS = 1_000;

/** Delay for extension confirm countdown */
export const EXTENSION_CONFIRM_COUNTDOWN_MS = 1_000;

/** Delay for session selector status updates */
export const SESSION_STATUS_DELAY_MS = 3_000;

/** Delay for UI render after compaction */
export const COMPACTION_RENDER_DELAY_MS = 1_000;

/** Maximum history rows to keep in memory */
export const MAX_HISTORY_ROWS = 500;

/** SNIFF bytes for transport detection */
export const SNIFF_BYTES = 4_096;

// ============================================================================
// Limits & Thresholds
// ============================================================================

/** Maximum lines in detail view */
export const MAX_DETAIL_LINES = 400;

/** Maximum characters in detail view */
export const MAX_DETAIL_CHARS = 32_000;

/** Maximum diff cells in detail view */
export const MAX_DIFF_CELLS = 250_000;

/** Maximum pending lines for stream highlighting */
export const MAX_PENDING_LINES = 400;

/** Maximum refresh interval for stream highlighting */
export const MAX_REFRESH_MS = 200;

/** Maximum OFM session IDs to cache */
export const MAX_OFM_SESSION_IDS = 256;

/** Maximum job output length */
export const MAX_JOB_OUTPUT_LENGTH = 12_000;

/** Maximum file size for stdin (20 MiB) */
export const MAX_STDIN_SIZE = 20 * 1_024 * 1_024;

/** Maximum file size for file uploads (20 MiB) */
export const MAX_FILE_SIZE = 20 * 1_024 * 1_024;

/** Terminal lost exit code (128 + SIGHUP) */
export const TERMINAL_LOST_EXIT_CODE = 129;

// ============================================================================
// File Permissions
// ============================================================================

/** Default file permission for config files (0o600) */
export const CONFIG_FILE_PERM = 0o600;

/** Default directory permission (0o700) */
export const CONFIG_DIR_PERM = 0o700;

// ============================================================================
// OSC Sequences
// ============================================================================

/** OSC 133 - Semantic Zones (Prompt Toolkit / Fish shell) */
export const OSC133_ZONE_START = '\x1b]133;A\x07';
export const OSC133_ZONE_END = '\x1b]133;B\x07';
export const OSC133_ZONE_FINAL = '\x1b]133;C\x07';

/** OSC 7577 - Program Resume (WezTerm, Kitty, etc.) */
export const OSC7577_RESUME = (token: string, command?: string) =>
  `\x1b]7577;${token};${command ?? ''}\x1b\\`;

/** OSC 7501 - Program Status */
export const OSC7501_STATUS = (status: string) => `\x1b]7501;${status}\x1b\\`;

// ============================================================================
// UI Padding & Spacing
// ============================================================================

/** Horizontal inset for message cards */
export const MESSAGE_PADDING_X = 2;

/** Vertical padding for message cards */
export const MESSAGE_PADDING_Y = 1;

/** Default panel width calculation offset */
export const PANEL_WIDTH_OFFSET = 10;

/** Maximum panel height for pickers */
export const MAX_PICKER_HEIGHT = 6;

/** Default search picker height */
export const DEFAULT_PICKER_HEIGHT = 6;

// ============================================================================
// Version & Protocol
// ============================================================================

/** Session format version */
export const SESSION_FORMAT_VERSION = 1;

/** OSC 7577 program resume token prefix */
export const PROGRAM_RESUME_TOKEN_PREFIX = 'session-';

/** Default effort levels */
export const DEFAULT_EFFORT_LEVELS = ['off', 'low', 'medium', 'high'] as const;

// ============================================================================
// Theme Colors (Hex)
// ============================================================================

/** Dark theme code block background */
export const DARK_MD_CODE_BLOCK_BG = '#333333';

/** Dark theme custom message text */
export const DARK_CUSTOM_MESSAGE_TEXT = '#333344';

/** Dark theme tool output background */
export const DARK_TOOL_OUTPUT_BG = '#333333';

/** Light theme code block background */
export const LIGHT_MD_CODE_BLOCK_BG = '#333333';

/** Light theme custom message text */
export const LIGHT_CUSTOM_MESSAGE_TEXT = '#333344';

/** Light theme tool output background */
export const LIGHT_TOOL_OUTPUT_BG = '#333333';

/** Tool diff removed color */
export const TOOL_DIFF_REMOVED = '#cc3333';

// ============================================================================
// GitHub / External
// ============================================================================

/** GitHub API URL for releases */
export const GITHUB_RELEASES_API =
  'https://api.github.com/repos/deepseek-ai/lazydsh/releases/latest';

/** GitHub Accept header for v3 API */
export const GITHUB_ACCEPT_HEADER = 'application/vnd.github.v3+json';

/** Default tools required for startup */
export const REQUIRED_STARTUP_TOOLS = ['fd', 'rg'] as const;

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Format bytes to human readable string
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1_024) return `${bytes}B`;
  if (bytes < 1_024 * 1_024) return `${(bytes / 1_024).toFixed(1)}KB`;
  return `${(bytes / (1_024 * 1_024)).toFixed(1)}MB`;
}

/**
 * Format duration in seconds to human readable string
 */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3_600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${Math.floor(seconds / 3_600)}h ${Math.floor((seconds % 3_600) / 60)}m`;
}

/**
 * Format token count to human readable string
 */
export function formatTokens(tokens: number): string {
  if (tokens < 1_000) return tokens.toString();
  if (tokens < 1_000_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return `${(tokens / 1_000_000).toFixed(1)}M`;
}
