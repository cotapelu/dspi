import { describe, expect, it } from 'vitest';
import {
  friendlyMessage,
  transportCause,
} from '../src/runtime/custom-providers/ofm-provider/transport-friendly.ts';

/**
 * Behavior tests for the two lanes' failure vocabulary and the socket-level
 * cause walk. Pure string logic — the rules' ORDER is part of the contract
 * (the quota rule must see a 429 before the region rule sees a 403).
 */

describe('friendlyMessage', () => {
  it('explains a tightened fingerprint gate', () => {
    expect(friendlyMessage('FreeTierError: fingerprint mismatch')).toContain(
      'upstream refused the free lane'
    );
  });

  it('names the quota wall without rewriting its discriminator', () => {
    const message = friendlyMessage('HTTP 429 FreeUsageLimitError');
    expect(message).toContain('429 FreeUsageLimitError');
    expect(message).toContain('free quota');
    expect(friendlyMessage('usage limit reached')).toBe(message);
    expect(friendlyMessage('rate limit exceeded')).toBe(message);
  });

  it('keeps the quota rule ahead of the region rule', () => {
    // The message matches both rules; order decides — quota wins.
    const message = friendlyMessage('429 from region with 403 forbidden');
    expect(message).toContain('free quota');
    expect(message).not.toContain('403');
  });

  it('explains region blocks in both spellings', () => {
    expect(friendlyMessage('RegionError: geo blocked')).toContain('egress region');
    expect(friendlyMessage('not available in your country')).toContain('egress region');
    expect(friendlyMessage('403 forbidden in this region')).toContain('egress region');
  });

  it('explains HTML error pages from the front proxy', () => {
    expect(friendlyMessage('got an HTML error page instead of JSON')).toContain('WAF');
    expect(friendlyMessage('<!doctype html><html>...')).toContain('WAF');
    expect(friendlyMessage('<html><body>nope</body></html>')).toContain('WAF');
  });

  it('explains retired model ids and paid-pool refusals', () => {
    expect(friendlyMessage('Model is unavailable')).toContain('free pool');
    expect(friendlyMessage('ModelError: gone')).toContain('free pool');
    expect(friendlyMessage('PAID_MODEL_AUTH_REQUIRED')).toContain('Kilo account');
  });

  it('explains credential and signature refusals', () => {
    expect(friendlyMessage('INVALID_TOKEN')).toContain('keyless');
    expect(friendlyMessage('authentication_required')).toContain('keyless');
    expect(friendlyMessage('signature rejected by gateway')).toContain('signature');
    expect(friendlyMessage('signature mismatch')).toContain('signature');
  });

  it('explains moderation blocks', () => {
    expect(friendlyMessage('content flagged by moderation')).toContain('moderation');
    expect(friendlyMessage('response filtered')).toContain('moderation');
  });

  it('returns null when no rule matches', () => {
    expect(friendlyMessage('socket hang up')).toBeNull();
    expect(friendlyMessage('')).toBeNull();
  });
});

describe('transportCause', () => {
  it('appends the first cause fact to a bare fetch failure', () => {
    const error = new Error('fetch failed');
    error.cause = { code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND api.kilo.ai' };
    expect(transportCause(error)).toBe(' — getaddrinfo ENOTFOUND api.kilo.ai');
  });

  it('combines code-only and message-only facts', () => {
    const error = new Error('fetch failed');
    error.cause = { code: 'ECONNRESET' };
    expect(transportCause(error)).toBe(' — ECONNRESET');
  });

  it('wraps a message that does not mention its code', () => {
    const error = new Error('fetch failed');
    error.cause = { code: 'CERT_HAS_EXPIRED', message: 'certificate alert fired' };
    expect(transportCause(error)).toBe(' — certificate alert fired (CERT_HAS_EXPIRED)');
  });

  it('walks at most three cause links and deduplicates', () => {
    const error = new Error('fetch failed');
    error.cause = {
      code: 'A1',
      cause: {
        code: 'A1', // duplicate of the first fact — dropped
        cause: { message: 'third fact', cause: { code: 'FOURTH' } },
      },
    };
    expect(transportCause(error)).toBe(' — A1; third fact');
  });

  it('stops at a non-object cause', () => {
    const error = new Error('fetch failed');
    error.cause = { code: 'FIRST', cause: 'string cause' };
    expect(transportCause(error)).toBe(' — FIRST');

    const nullCause = new Error('fetch failed');
    nullCause.cause = { code: 'FIRST', cause: null };
    expect(transportCause(nullCause)).toBe(' — FIRST');
  });

  it('returns an empty string when the chain names nothing', () => {
    expect(transportCause(new Error('fetch failed'))).toBe('');
    expect(transportCause(undefined)).toBe('');
    expect(transportCause('plain string')).toBe('');
    const empty = new Error('fetch failed');
    empty.cause = { cause: {} };
    expect(transportCause(empty)).toBe('');
  });

  it('takes only the first line of a multi-line cause message', () => {
    const error = new Error('fetch failed');
    error.cause = { message: '  first line\nsecond line  ' };
    expect(transportCause(error)).toBe(' — first line');
  });
});
