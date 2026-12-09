import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  parseProcRssBytes,
  procStatusSupported,
  summarizeSamples,
} from '../../scripts/lib/proc-rss.ts';

/** A trimmed /proc/<pid>/status as the kernel actually emits it. */
const PROC_STATUS = [
  'Name:\tnode',
  'Umask:\t0022',
  'State:\tR (running)',
  'VmPeak:\t   65124 kB',
  'VmSize:\t   65012 kB',
  'VmRSS:\t    62880 kB',
  'RssAnon:\t   40000 kB',
].join('\n');

describe('parseProcRssBytes', () => {
  it('converts the VmRSS line from kB to bytes', () => {
    expect(parseProcRssBytes(PROC_STATUS)).toBe(62880 * 1024);
  });

  it('ignores the other Vm* lines', () => {
    // VmPeak/VmSize must not be mistaken for RSS.
    expect(parseProcRssBytes('VmPeak:\t 999999 kB\nVmSize:\t 888888 kB')).toBeUndefined();
  });

  it('returns undefined when a dead pid leaves no status text', () => {
    expect(parseProcRssBytes('')).toBeUndefined();
  });

  it('returns undefined for malformed values', () => {
    expect(parseProcRssBytes('VmRSS:\t 12.5 kB')).toBeUndefined();
    expect(parseProcRssBytes('VmRSS:  0')).toBeUndefined();
    expect(parseProcRssBytes('VmRSS:\t -8 kB')).toBeUndefined();
  });

  it('does not match VmRSS in the middle of another key', () => {
    expect(parseProcRssBytes('ThreadsVmRSS:\t 4096 kB')).toBeUndefined();
  });
});

describe('formatBytes', () => {
  it('formats bytes, KB, MB and GB', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.00 KB');
    expect(formatBytes(62880 * 1024)).toBe('61.41 MB');
    expect(formatBytes(3 * 1024 ** 3)).toBe('3.00 GB');
  });

  it('renders a missing sample as n/a instead of NaN', () => {
    // The regression this guards: a peak over zero samples printed as
    // "-Infinity MB" and an undefined heap as "NaN MB".
    expect(formatBytes(undefined)).toBe('n/a');
    expect(formatBytes(Number.NaN)).toBe('n/a');
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('n/a');
  });
});

describe('summarizeSamples', () => {
  it('reports peak and mean for a normal run', () => {
    expect(summarizeSamples([10, 30, 20])).toEqual({ peakBytes: 30, meanBytes: 20 });
  });

  it('reports the single sample as both peak and mean', () => {
    expect(summarizeSamples([42])).toEqual({ peakBytes: 42, meanBytes: 42 });
  });

  it('yields undefined for both fields when there are no samples', () => {
    // The regression this guards: Math.max() over an empty array is -Infinity
    // and Math.min() is Infinity, which surfaced as "-Infinity MB".
    expect(summarizeSamples([])).toEqual({ peakBytes: undefined, meanBytes: undefined });
  });

  it('formats those undefined fields as n/a rather than NaN/-Infinity', () => {
    const { peakBytes, meanBytes } = summarizeSamples([]);
    expect(formatBytes(peakBytes)).toBe('n/a');
    expect(formatBytes(meanBytes)).toBe('n/a');
  });
});

describe('procStatusSupported', () => {
  it('agrees with the current platform', () => {
    expect(procStatusSupported()).toBe(process.platform === 'linux');
  });
});
