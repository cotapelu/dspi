/**
 * OSC (Operating System Command) sequences for terminal shell integration.
 * Centralized to avoid duplication across components.
 */

/** OSC 133 - Semantic Zones (Prompt Toolkit / Fish shell) */
export const OSC133_ZONE_START = '\x1b]133;A\x07';
export const OSC133_ZONE_END = '\x1b]133;B\x07';
export const OSC133_ZONE_FINAL = '\x1b]133;C\x07';

/** OSC 7577 - Program Resume (WezTerm, Kitty, etc.) */
export const OSC7577_RESUME = (token: string, command?: string) =>
  `\x1b]7577;${token};${command ?? ''}\x1b\\`;

/** OSC 7501 - Program Status */
export const OSC7501_STATUS = (status: string) => `\x1b]7501;${status}\x1b\\`;
