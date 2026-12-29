/** Shared helpers used across the chain command sub-modules. */

function deadSuffix(check: { dead: string[] }): string {
  return check.dead.length > 0 ? ` — not resolving right now: ${check.dead.join(', ')}` : '';
}

function strategyLabel(strategy: string, stickyLimit: number): string {
  return `${strategy}${stickyLimit > 1 ? `:${stickyLimit}` : ''}`;
}

export { deadSuffix, strategyLabel };
