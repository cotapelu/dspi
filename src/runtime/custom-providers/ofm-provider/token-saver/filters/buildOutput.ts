/**
 * Compact build-tool output (npm, yarn, cargo, rustc, maven, gradle).
 *
 * Ported verbatim from `src/token-saver/rtk/filters/buildOutput.js`. Build logs
 * are mostly progress: "Compiling X" once per crate, "Downloading X" once per
 * package, deprecation spam. The parts a model can act on are the errors (with
 * rustc's continuation lines, which carry the file, the span and the note), a
 * bounded number of warnings, and the final summary. Everything else is
 * replaced by counts, so the model still learns that work happened without
 * paying for each line of it.
 *
 * @module pi-extension/token-saver/filters/buildOutput.js
 */

import type { RtkFilter } from '../applyFilter.js';

// Cargo/rustc error continuation: " --> file:line", "  |", "N | code", "  = note: ..."
const RE_CARGO_ERR_CONT = /^\s*(-->|\||\d+\s*\||=)/;
const DEPRECATION_KEEP = 3;
const WARNING_KEEP = 5;

interface BuildOutputState {
  errors: string[];
  warnings: string[];
  deprecations: string[];
  summary: string | null;
  compilingCount: number;
  downloadingCount: number;
  inCargoError: boolean;
}

export function buildOutput(input: string): string {
  const lines = input.split('\n');
  if (lines.length === 0) return input;

  const state: BuildOutputState = {
    errors: [],
    warnings: [],
    deprecations: [],
    summary: null,
    compilingCount: 0,
    downloadingCount: 0,
    inCargoError: false,
  };

  for (const line of lines) processBuildLine(state, line);
  return buildOutputResult(state, input);
}

function processBuildLine(state: BuildOutputState, line: string): void {
  const trimmed = line.trim();
  handleCargoErrorContinuation(state, line, trimmed);
  if (!trimmed) return;
  classifyAndStore(state, line, trimmed);
}

function handleCargoErrorContinuation(
  state: BuildOutputState,
  line: string,
  trimmed: string
): void {
  if (!state.inCargoError) return;
  if (!trimmed) {
    state.inCargoError = false;
    return;
  }
  if (RE_CARGO_ERR_CONT.test(line)) {
    state.errors.push(line);
    return;
  }
  state.inCargoError = false;
}

function classifyAndStore(state: BuildOutputState, line: string, trimmed: string): void {
  if (handleError(state, line, trimmed)) return;
  if (handleDeprecation(state, line, trimmed)) return;
  if (handleWarning(state, line, trimmed)) return;
  if (handleCompiling(state, trimmed)) return;
  if (handleDownloading(state, trimmed)) return;
  handleSummary(state, line, trimmed);
}

function handleError(state: BuildOutputState, line: string, trimmed: string): boolean {
  if (isNpmError(trimmed) || isCargoError(trimmed) || isMavenError(trimmed)) {
    state.errors.push(line);
    if (isCargoError(trimmed)) state.inCargoError = true;
    return true;
  }
  return false;
}

function handleDeprecation(state: BuildOutputState, line: string, trimmed: string): boolean {
  if (isDeprecation(trimmed)) {
    state.deprecations.push(line);
    return true;
  }
  return false;
}

function handleWarning(state: BuildOutputState, line: string, trimmed: string): boolean {
  if (isWarning(trimmed)) {
    state.warnings.push(line);
    if (isCargoWarningContinuation(line)) state.inCargoError = true;
    return true;
  }
  return false;
}

function handleCompiling(state: BuildOutputState, trimmed: string): boolean {
  if (isCompiling(trimmed)) {
    state.compilingCount++;
    return true;
  }
  return false;
}

function handleDownloading(state: BuildOutputState, trimmed: string): boolean {
  if (isDownloading(trimmed)) {
    state.downloadingCount++;
    return true;
  }
  return false;
}

function handleSummary(state: BuildOutputState, line: string, trimmed: string): void {
  if (isSummaryLine(trimmed)) {
    state.summary = state.summary ? `${state.summary}\n${line}` : line;
  }
}

function isNpmError(trimmed: string): boolean {
  return /^npm (ERR!|error)/i.test(trimmed) || /^yarn error/i.test(trimmed);
}

function isDeprecation(trimmed: string): boolean {
  return /^npm warn deprecated/i.test(trimmed);
}

function isCargoError(trimmed: string): boolean {
  return /^error(\[|:)/i.test(trimmed) || trimmed.startsWith('error -->');
}

function isMavenError(trimmed: string): boolean {
  return /^ERROR:/i.test(trimmed) || /^\[ERROR\]/i.test(trimmed) || /^BUILD FAILED/i.test(trimmed);
}

function isWarning(trimmed: string): boolean {
  return (
    /^warning(\[|:)/i.test(trimmed) ||
    trimmed.startsWith('warning -->') ||
    /^\[WARNING\]/i.test(trimmed)
  );
}

function isCompiling(trimmed: string): boolean {
  return /^\s*Compiling\s+\S+/i.test(trimmed);
}

function isDownloading(trimmed: string): boolean {
  return /^\s*Downloading\s+\S+/i.test(trimmed) || /^Fetching\s+/i.test(trimmed);
}

function isSummaryLine(trimmed: string): boolean {
  return (
    /^(added|removed|changed|audited|installed)\s+\d+\s+package/i.test(trimmed) ||
    /^\s*Finished\s+/i.test(trimmed) ||
    /^BUILD SUCCESS/i.test(trimmed) ||
    /^\d+\s+(vulnerabilities|packages?|warnings?|errors?)/i.test(trimmed) ||
    /^Successfully (installed|built)/i.test(trimmed) ||
    /^To address .* issues/i.test(trimmed) ||
    /^Run `npm (audit|fund)`/i.test(trimmed) ||
    /packages are looking for funding/i.test(trimmed)
  );
}

function isCargoWarningContinuation(line: string): boolean {
  return line.startsWith('warning -->');
}

function buildOutputResult(state: BuildOutputState, input: string): string {
  let out = formatDeprecations(state);
  out += formatCounts(state);
  out += formatErrors(state);
  out += formatWarnings(state);
  if (state.summary) out += `${state.summary}\n`;
  return out.replace(/\n+$/, '') || input;
}

function formatDeprecations(state: BuildOutputState): string {
  let out = '';
  const keepDep = state.deprecations.slice(0, DEPRECATION_KEEP);
  for (const d of keepDep) out += `${d}\n`;
  if (state.deprecations.length > DEPRECATION_KEEP) {
    out += `... +${state.deprecations.length - DEPRECATION_KEEP} more deprecated packages\n`;
  }
  return out;
}

function formatCounts(state: BuildOutputState): string {
  let out = '';
  if (state.compilingCount > 0) {
    out += `Compiled ${state.compilingCount} packages\n`;
  }
  if (state.downloadingCount > 0) {
    out += `Downloaded ${state.downloadingCount} packages\n`;
  }
  return out;
}

function formatErrors(state: BuildOutputState): string {
  let out = '';
  for (const e of state.errors) out += `${e}\n`;
  return out;
}

function formatWarnings(state: BuildOutputState): string {
  let out = '';
  const keepWarnings = state.warnings.slice(0, WARNING_KEEP);
  for (const w of keepWarnings) out += `${w}\n`;
  if (state.warnings.length > WARNING_KEEP) {
    out += `... +${state.warnings.length - WARNING_KEEP} more warnings\n`;
  }
  return out;
}

(buildOutput as RtkFilter).filterName = 'build-output';
