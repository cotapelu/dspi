/**
 * Format a duration in seconds into a compact human-readable string (e.g., "2h 30m 5s").
 */
export function formatDuration(seconds: number): string {
  let remaining = Math.max(0, Math.floor(seconds));
  const parts: string[] = [];
  for (const [unit, size] of [
    ['d', 86400],
    ['h', 3600],
    ['m', 60],
    ['s', 1],
  ] as const) {
    const amount = Math.floor(remaining / size);
    remaining %= size;
    if (amount || unit === 's') parts.push(amount + unit);
  }
  return parts.join(' ');
}

/**
 * Format a token count using compact notation (e.g., "1.2k", "3.4M").
 * @param uppercase - Use uppercase suffixes (K, M) instead of default lowercase (k, m)
 */
export function formatTokens(tokens: number, uppercase = false): string {
  const tokenFormat = new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  });
  const formatted = tokenFormat.format(tokens).toLowerCase();
  return uppercase ? formatted.toUpperCase() : formatted;
}
