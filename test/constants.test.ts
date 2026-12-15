import { describe, expect, it } from 'vitest';
import {
  AUTO_CANCEL_MS,
  BRAND_ANIMATION_PERIOD_MS,
  CONFIG_DIR_PERM,
  CONFIG_FILE_PERM,
  COUNTDOWN_UPDATE_MS,
  EXTENSION_CONFIRM_COUNTDOWN_MS,
  FILTER_DEBOUNCE_MS,
  GITHUB_ACCEPT_HEADER,
  GITHUB_RELEASES_API,
  LOOP_ITERATION_DELAY_MS,
  MAX_DETAIL_CHARS,
  MAX_DETAIL_LINES,
  MAX_DIFF_CELLS,
  MAX_FILE_SIZE,
  MAX_HISTORY_ROWS,
  MAX_JOB_OUTPUT_LENGTH,
  MAX_OFM_SESSION_IDS,
  MAX_PENDING_LINES,
  MAX_PICKER_HEIGHT,
  MAX_REFRESH_MS,
  MAX_STDIN_SIZE,
  MESSAGE_PADDING_X,
  MESSAGE_PADDING_Y,
  PANEL_WIDTH_OFFSET,
  REQUIRED_STARTUP_TOOLS,
  RUNTIME_SERVICES_TIMEOUT_MS,
  SESSION_STATUS_DELAY_MS,
  TERMINAL_LOST_EXIT_CODE,
} from '../src/utils/constants.ts';

/**
 * Every constant here replaced a literal that already existed at its call
 * site, so these assertions are drift guards: changing a value is a decision
 * this suite forces you to make explicitly, and a value that no longer matches
 * its consumer fails `npm test` instead of silently diverging.
 */
describe('constants drift guards', () => {
  it('keeps the deferred-service budget the runtime waits with', () => {
    expect(RUNTIME_SERVICES_TIMEOUT_MS).toBe(15_000);
  });

  it('keeps the selector debounce and status lifetimes', () => {
    expect(FILTER_DEBOUNCE_MS).toBe(80);
    expect(SESSION_STATUS_DELAY_MS).toBe(3_000);
  });

  it('keeps the timer cadences the panels animate with', () => {
    expect(LOOP_ITERATION_DELAY_MS).toBe(1_000);
    expect(COUNTDOWN_UPDATE_MS).toBe(1_000);
    expect(EXTENSION_CONFIRM_COUNTDOWN_MS).toBe(1_000);
    expect(AUTO_CANCEL_MS).toBe(100);
    expect(BRAND_ANIMATION_PERIOD_MS).toBe(2_400);
  });

  it('keeps the detail view caps the renderer truncates at', () => {
    expect(MAX_DETAIL_LINES).toBe(400);
    expect(MAX_DETAIL_CHARS).toBe(32_000);
    expect(MAX_DIFF_CELLS).toBe(250_000);
  });

  it('keeps the stream highlighter budget', () => {
    expect(MAX_PENDING_LINES).toBe(400);
    expect(MAX_REFRESH_MS).toBe(200);
  });

  it('keeps the history and job-output windows', () => {
    expect(MAX_HISTORY_ROWS).toBe(500);
    expect(MAX_JOB_OUTPUT_LENGTH).toBe(12_000);
    expect(MAX_OFM_SESSION_IDS).toBe(256);
  });

  it('keeps the 20 MiB input limits', () => {
    expect(MAX_STDIN_SIZE).toBe(20 * 1_024 * 1_024);
    expect(MAX_FILE_SIZE).toBe(20 * 1_024 * 1_024);
  });

  it('keeps the exit code the crash handler dies with', () => {
    // 128 + SIGHUP.
    expect(TERMINAL_LOST_EXIT_CODE).toBe(129);
  });

  it('keeps the file and directory modes', () => {
    expect(CONFIG_FILE_PERM).toBe(0o600);
    expect(CONFIG_DIR_PERM).toBe(0o700);
  });

  it('keeps the card geometry the two message components share', () => {
    expect(MESSAGE_PADDING_X).toBe(2);
    expect(MESSAGE_PADDING_Y).toBe(1);
  });

  it('keeps the picker geometry', () => {
    expect(MAX_PICKER_HEIGHT).toBe(6);
    expect(PANEL_WIDTH_OFFSET).toBe(10);
  });

  it('keeps the startup check pointing at the repository that exists', () => {
    expect(GITHUB_RELEASES_API).toBe('https://api.github.com/repos/cotapelu/dspi/releases/latest');
    expect(GITHUB_ACCEPT_HEADER).toBe('application/vnd.github.v3+json');
    expect(REQUIRED_STARTUP_TOOLS).toEqual(['fd', 'rg']);
  });
});
