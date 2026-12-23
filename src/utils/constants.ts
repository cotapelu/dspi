/**
 * Shared constants for dspi.
 *
 * Every export here has a live consumer: each value was lifted from a literal
 * that already existed in the tree, with the value and the semantics verified
 * identical at the call site (a drifted copy is worse than a duplicated
 * literal, so nothing was "centralized" speculatively). Constants with no
 * consumer were dropped rather than parked here for later.
 *
 * TODO.md records the follow-up: the ~50 remaining inline literals that have
 * no single owner yet (per-provider backoff windows, animation frame rates,
 * per-panel geometry) stay where they are until a second call site needs them.
 */

// ── Timeouts & delays (ms) ───────────────────────────────────────────────────

/** Default budget for the deferred plugin rows to publish their services. */
export const RUNTIME_SERVICES_TIMEOUT_MS = 15_000;

/** Debounce for the filter boxes of the model and session selectors. */
export const FILTER_DEBOUNCE_MS = 80;

/** Pause between loop-mode iterations. */
export const LOOP_ITERATION_DELAY_MS = 1_000;

/** Repaint cadence of the countdown timers (extension confirm, prompts). */
export const COUNTDOWN_UPDATE_MS = 1_000;

/** Repaint cadence of the extension-confirmation countdown. */
export const EXTENSION_CONFIRM_COUNTDOWN_MS = 1_000;

/** Auto-cancel delay of the user-message selector when nothing is picked. */
export const AUTO_CANCEL_MS = 100;

/** Period of the provider brand glow/shimmer animation. */
export const BRAND_ANIMATION_PERIOD_MS = 2_400;

/** How long a session-selector status line stays up. */
export const SESSION_STATUS_DELAY_MS = 3_000;

// ── Limits ───────────────────────────────────────────────────────────────────

/** Rows kept in memory when a resumed session replays into the transcript. */
export const MAX_HISTORY_ROWS = 500;

/** Maximum lines in the detail view. */
export const MAX_DETAIL_LINES = 400;

/** Maximum characters in the detail view. */
export const MAX_DETAIL_CHARS = 32_000;

/**
 * Maximum diff cell budget (`old × new` lines) before word-level highlighting
 * is abandoned for a coarse two-column diff.
 */
export const MAX_DIFF_CELLS = 250_000;

/** Maximum buffered lines a stream highlighter keeps before dropping. */
export const MAX_PENDING_LINES = 400;

/** Minimum gap between two stream-highlighter repaints. */
export const MAX_REFRESH_MS = 200;

/** Job output kept in memory; older text is replaced by an omitted marker. */
export const MAX_JOB_OUTPUT_LENGTH = 12_000;

/** OFM session ids cached before the map is cleared wholesale. */
export const MAX_OFM_SESSION_IDS = 256;

/** Maximum stdin size for piped prompts (20 MiB). */
export const MAX_STDIN_SIZE = 20 * 1_024 * 1_024;

/** Maximum size of an attached file (20 MiB). */
export const MAX_FILE_SIZE = 20 * 1_024 * 1_024;

/** Maximum rows a picker shows at once. */
export const MAX_PICKER_HEIGHT = 6;

// ── Exit codes ──────────────────────────────────────────────────────────────

/** Terminal lost exit code (128 + SIGHUP). */
export const TERMINAL_LOST_EXIT_CODE = 129;

// ── File permissions ─────────────────────────────────────────────────────────

/** Mode for user-private files dspi writes (settings, theme choice). */
export const CONFIG_FILE_PERM = 0o600;

/** Mode for the directories dspi creates under the profile home. */
export const CONFIG_DIR_PERM = 0o700;

// ── UI geometry ──────────────────────────────────────────────────────────────

/** Horizontal inset of the message cards. */
export const MESSAGE_PADDING_X = 1;

/** Vertical inset of the message cards. */
export const MESSAGE_PADDING_Y = 1;

/** Rows subtracted from the terminal height to size an overlay panel. */
export const PANEL_WIDTH_OFFSET = 10;

// ── External ─────────────────────────────────────────────────────────────────

/** Releases endpoint the startup version check reads. */
export const GITHUB_RELEASES_API = 'https://api.github.com/repos/cotapelu/dspi/releases/latest';

/** Accept header for the GitHub v3 API. */
export const GITHUB_ACCEPT_HEADER = 'application/vnd.github.v3+json';

/** CLI tools the startup check requires on PATH. */
export const REQUIRED_STARTUP_TOOLS = ['fd', 'rg'] as const;
