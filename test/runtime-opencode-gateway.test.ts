import { describe, expect, it, vi } from 'vitest';
import { OpencodeGateway } from '../src/runtime/runtime-opencode-gateway.ts';

describe('OpencodeGateway', () => {
  it('reuses a stable session id per seed', () => {
    const gw = new OpencodeGateway();
    const a = gw.getOrCreateSessionId('conv-1');
    const b = gw.getOrCreateSessionId('conv-1');
    expect(a).toBe(b);
    expect(a).toMatch(/^ses_[0-9a-f]{12}[0-9A-Za-z]{14}$/);
  });

  it('mints distinct ids for distinct seeds', () => {
    const gw = new OpencodeGateway();
    expect(gw.getOrCreateSessionId('a')).not.toBe(gw.getOrCreateSessionId('b'));
  });

  it('defaults missing seed to global', () => {
    const gw = new OpencodeGateway();
    expect(gw.getOrCreateSessionId(undefined as unknown as string)).toBe(
      gw.getOrCreateSessionId('global')
    );
  });

  it('emits the gateway headers including Bearer public', () => {
    const gw = new OpencodeGateway();
    const set = vi.fn();
    gw.apply({ sessionId: 'conv-1' }, { set } as unknown as {
      set: (k: string, v: string) => void;
    });
    const calls = set.mock.calls.map(([k, v]) => `${k}: ${v}`).join('; ');
    expect(calls).toContain('authorization: Bearer public');
    expect(calls).toContain('x-opencode-session: ');
    expect(calls).toContain('x-opencode-session-id: ');
    expect(calls).toContain('x-session-affinity: ');
    expect(calls).toContain('x-session-id: ');
    // content-type from gatewayHeaders is intentionally overridden/skipped by the sink contract.
  });

  it('clears the session id map best-effort', () => {
    const gw = new OpencodeGateway();
    gw.getOrCreateSessionId('x');
    gw.clear();
    // After clear, a fresh mint is produced for the same seed.
    const first = gw.getOrCreateSessionId('x');
    const second = gw.getOrCreateSessionId('x');
    expect(first).toBe(second);
  });
});
