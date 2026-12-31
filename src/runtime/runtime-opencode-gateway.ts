/**
 * OpenCode free-lane session id minting + gateway headers.
 *
 * Extracted from `runtime.ts` God Object (see P1-2). One stable session id per
 * DSH conversation (keyed by the OpenCode session id seed), reused across
 * requests. The map is capped at `MAX_OFM_SESSION_IDS` and cleared wholesale
 * when the cap is hit — one Runtime manages at most one session, so this is
 * best-effort by design.
 */
import { MAX_OFM_SESSION_IDS } from '../utils/constants.ts';
import { gatewayHeaders, sessionFor } from './custom-providers/ofm-provider/fingerprint.js';

/** Shape of the request passed to the gateway header handler. */
export interface GatewayRequest {
  sessionId?: string;
}

/** Shape of the mutable headers sink the handler writes into. */
export interface HeadersSink {
  set(key: string, value: string): void;
}

/**
 * Mint (and reuse) a stable OpenCode session id per DSH conversation, then emit
 * the four matching session headers the free gate checks. The static UA /
 * client / project / authorization come from the route profile.
 */
export class OpencodeGateway {
  private readonly sessionIds = new Map<string, string>();

  /** Mint (and reuse) a stable OpenCode session id per DSH conversation. */
  getOrCreateSessionId(seed: string): string {
    const found = this.sessionIds.get(seed);
    if (found !== undefined) return found;
    const sessionId = sessionFor(seed);
    if (this.sessionIds.size >= MAX_OFM_SESSION_IDS) {
      this.sessionIds.clear();
    }
    this.sessionIds.set(seed, sessionId);
    return sessionId;
  }

  /** Emit the four matching OpenCode session headers the free gate checks. */
  apply(request: GatewayRequest, result: HeadersSink): void {
    const sessionId = this.getOrCreateSessionId(request.sessionId ?? 'global');
    for (const [key, value] of Object.entries(
      gatewayHeaders({ session: sessionId, stream: true })
    )) {
      const name = key.toLowerCase();
      if (name !== 'authorization' && name !== 'content-type') {
        result.set(key, value);
      }
    }
    result.set('authorization', 'Bearer public');
  }

  /** Best-effort clear when the session is closing. */
  clear(): void {
    try {
      this.sessionIds.clear();
    } catch {
      // Best-effort: a half-initialized handle must not block close.
    }
  }
}
