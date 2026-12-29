/**
 * The two lanes' failure vocabulary — friendly quota/region/HTML copy and
 * the socket-level cause walk, split out of ./transport.ts. Pure string
 * logic; no provider dependencies.
 */

/**
 * The two lanes' failure vocabulary, in words the user can act on. The
 * gateways name their refusals inside the body and pi's error formatting
 * stringifies that body into `errorMessage`; a bare `HTTP 403` tells nobody
 * anything. Order matters: the quota rule must see a 429 before the region
 * rule sees a 403.
 */
const FRIENDLY_RULES: { test: (message: string) => boolean; friendly: string }[] = [
  {
    test: (m) => /FreeTierError/i.test(m),
    friendly:
      'upstream refused the free lane: the client fingerprint no longer matches (the gateway tightened its gate). Update this extension; the lane needs no key, so nothing on your side is wrong.',
  },
  {
    // The upstream's own discriminator stays in the text on purpose: pi-ai reads
    // `FreeUsageLimitError` as a non-retryable account limit, and rewriting it
    // into a bare "429" would put quota walls into the retryable set — the same
    // turn, paid three times, arriving later.
    test: (m) => /FreeUsageLimitError|429|usage limit|rate limit/i.test(m),
    friendly:
      'free quota for this egress is spent (429 FreeUsageLimitError). The lane meters per session/IP; wait for the reset, change egress, or fall back to another lane/model.',
  },
  {
    test: (m) =>
      /RegionError|not available in your country/i.test(m) ||
      (/region/i.test(m) && /403|forbidden/i.test(m)),
    friendly:
      'upstream blocks this model for this egress region (403). Route the request through a proxy (NODE_USE_ENV_PROXY=1 with HTTPS_PROXY) and retry.',
  },
  {
    test: (m) => /HTML error page/i.test(m) || /^\s*<(!doctype|html[\s>])/i.test(m),
    friendly:
      "the gateway's front proxy answered with an HTML error page — usually a WAF or a body-size limit in front of the gateway; if this hit a long conversation, its request size is the likely trigger.",
  },
  {
    test: (m) => /Model is unavailable|ModelError/i.test(m),
    friendly: 'the gateway no longer routes this model id on the free pool; pick another model.',
  },
  {
    test: (m) => /PAID_MODEL_AUTH_REQUIRED/i.test(m),
    friendly:
      'this model is not on the free pool: it needs a Kilo account, so this keyless lane does not serve it; pick a model from the free roster.',
  },
  {
    test: (m) => /INVALID_TOKEN|authentication_required/i.test(m),
    friendly:
      "the gateway refused the request's credentials — this lane is keyless, so this means the request carried a token it should not have; update the extension.",
  },
  {
    test: (m) => /signature rejected|signature mismatch/i.test(m),
    friendly:
      'the gateway rejected the request signature — the request body was modified in transit; if a local proxy plugin is installed, disable it for this lane.',
  },
  {
    test: (m) => /moderation|flagged|filtered/i.test(m),
    friendly:
      "the upstream blocked this request's content (moderation): the free model refused it, which is a terms problem, not a key or transport fault.",
  },
];

/** The first rule the message matches, or `null` when none does. */
export function friendlyMessage(message: string) {
  for (const rule of FRIENDLY_RULES) if (rule.test(message)) return rule.friendly;
  return null;
}

/** One cause node's actionable fact: its code, its first line, or both. */
function causeFact(node: any): string {
  const code = typeof node.code === 'string' && node.code !== '' ? node.code : '';
  const line = typeof node.message === 'string' ? node.message.split('\n')[0].trim() : '';
  if (line === '' && code === '') return '';
  return line === '' || line.includes(code) ? (line === '' ? code : line) : `${line} (${code})`;
}

/**
 * The socket-level fact behind a transport failure, walked off the error's
 * `cause` chain (ported from src/http.js).
 *
 * Node's fetch collapses every DNS, TCP and TLS refusal into `TypeError: fetch
 * failed`; the reason a user could act on — the ENOTFOUND, the ECONNRESET, the
 * certificate alert — lives one or two `cause` links deeper. Walk at most three
 * links, deduplicate, and append so a bare "fetch failed" reads "fetch failed —
 * getaddrinfo ENOTFOUND opencode.ai". Returns '' when the chain names nothing.
 */
export function transportCause(error: unknown) {
  const parts: string[] = [];
  let node: any = error;
  for (let depth = 0; depth < 3 && node?.cause !== undefined; depth += 1) {
    node = node.cause;
    if (node === null || typeof node !== 'object') break;
    const fact = causeFact(node);
    if (fact !== '' && !parts.includes(fact)) parts.push(fact);
  }
  return parts.length > 0 ? ` — ${parts.join('; ')}` : '';
}
