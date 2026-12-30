/**
 * Runtime Fetch Lanes — fetch wrapper + custom auth providers extracted from Runtime class.
 * Wraps globalThis.fetch once at import: OpenCode free-tier requests ride a Bun worker,
 * keyless bearer placeholders are stripped before the wire.
 * Re-exported from runtime.ts for backward compatibility.
 */

import {
  KILO_PROVIDER_ID,
  KILO_DISPLAY_NAME,
  KILO_API_KEY_ENV,
} from './custom-providers/kilo-config.js';
import {
  OFM_KILO_PROVIDER_ID,
  OFM_KILO_DISPLAY_NAME,
  OFM_KILO_API_KEY_ENV,
} from './custom-providers/ofm-kilo-config.js';
import {
  OFM_OPENCODE_PROVIDER_ID,
  OFM_OPENCODE_DISPLAY_NAME,
} from './custom-providers/ofm-opencode-config.js';
import { gatewayHeaders, sessionFor } from './custom-providers/ofm-provider/fingerprint.js';
import type { AuthProvider } from './contract.ts';
import { bunFetch, shouldTunnel } from './custom-providers/ofm-provider/bun-fetch.js';

/** Custom routes such as Kilo do not ship an authorization flow through
 * llm-pi-ai (they are hand-declared), so they are offered directly here,
 * mirroring the DeepSeek seam, so the TUI can sign in to them. */
export const CUSTOM_AUTH_PROVIDERS: readonly AuthProvider[] = [
  {
    value: KILO_PROVIDER_ID,
    label: KILO_DISPLAY_NAME,
    description: `${KILO_PROVIDER_ID} · API key`,
  },
  {
    value: OFM_KILO_PROVIDER_ID,
    label: OFM_KILO_DISPLAY_NAME,
    description: `${OFM_KILO_PROVIDER_ID} · No credentials required`,
  },
  {
    value: OFM_OPENCODE_PROVIDER_ID,
    label: OFM_OPENCODE_DISPLAY_NAME,
    description: `${OFM_OPENCODE_PROVIDER_ID} · No credentials required`,
  },
];

/** The request URL a fetch input names, in any of its three shapes. */
function fetchInputUrl(input: Parameters<typeof fetch>[0]): string | undefined {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  if (input !== null && typeof input === 'object' && 'url' in input) {
    const urlValue = (input as { url?: unknown }).url;
    if (typeof urlValue === 'string') return urlValue;
  }
  return undefined;
}

/** Placeholder bearer tokens the keyless free lanes must never ship. */
const KEYLESS_PLACEHOLDER_AUTH = new Set(['bearer public', 'bearer unused']);

function stripPlaceholderAuthorization(
  input: Parameters<typeof fetch>[0],
  init: Parameters<typeof fetch>[1]
): { input: Parameters<typeof fetch>[0]; init: Parameters<typeof fetch>[1] } {
  const source = init?.headers ?? (input instanceof Request ? input.headers : undefined);
  const headers = new Headers(source);
  const auth = headers.get('authorization');
  if (auth === null || !KEYLESS_PLACEHOLDER_AUTH.has(auth.trim().toLowerCase()))
    return { input, init };
  headers.delete('authorization');
  return { input, init: { ...init, headers } };
}

/**
 * Module-level fetch wrapper, applied once at import (a second global
 * reassignment upsets the native test fixture, which reads `globalThis.fetch`
 * identity at boot): OpenCode free-tier requests ride a Bun worker (their TLS
 * gate).
 *
 * The Kilo pool is deliberately NOT stripped here. The wrapper used to drop
 * the Authorization header for every `api.kilo.ai/api/gateway` URL — but the
 * PAID `kilo` route and the keyless `ofm-kilo` lane share that exact base
 * URL, so the paid route lost its credential on every request. Keyless is a
 * property of the provider, not of the host: the free lane already drops its
 * own header (its fetch composition in ofm-provider/kilo.ts) and the
 * provider-scoped `llm-pi-ai/request-headers` hook below deletes it for
 * `ofm-kilo` only. The paid route keeps whatever credential it resolved.
 *
 * Passthrough defers to the CURRENT `globalThis.fetch` (not the one captured
 * at import), so a later monkeypatch — a test stub, or another lane wrapper
 * installed afterwards — is honoured rather than shadowed; the captured
 * original is only used when the current fetch is this very wrapper, which
 * would otherwise recurse forever.
 */
let fetchLanesWrapped = false;

export function wrapFetchForLanes(): void {
  if (fetchLanesWrapped) return;
  fetchLanesWrapped = true;
  const prior = globalThis.fetch.bind(globalThis);
  const wrapper = (async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1]
  ): Promise<Response> => {
    const url = fetchInputUrl(input);
    if (typeof url === 'string' && shouldTunnel(url)) return bunFetch(input, init);
    const { input: bare, init: bareInit } = stripPlaceholderAuthorization(input, init);
    const current = globalThis.fetch;
    const base = current === wrapper ? prior : current;
    return typeof base === 'function' ? base(bare, bareInit) : prior(bare, bareInit);
  }) as typeof fetch;
  globalThis.fetch = wrapper;
}
