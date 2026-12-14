/**
 * Test environment setup.
 *
 * The suite asserts exact 24-bit ANSI sequences (`\x1b[38;2;77;107;254m`),
 * which pi-tui only emits when it detects a truecolor terminal. Detection
 * reads `COLORTERM` at first `getCapabilities()` call, and CI runners have no
 * TTY and no `COLORTERM`, so `getTerminalColorMode()` fell back to `"256color"`
 * and every colour assertion failed while passing locally.
 *
 * Forcing the capability here makes the suite independent of the host
 * environment — it now runs identically in CI and on a developer machine.
 */
import { setCapabilityOverrides } from '@earendil-works/pi-tui';

process.env.COLORTERM ??= 'truecolor';
setCapabilityOverrides({ trueColor: true });
