/**
 * Security scan gate (FULL-ORDER §9.19 / §19 gate 12).
 *
 * Fails only on advisories that are NEW relative to `scripts/audit-baseline.txt`
 * — the "no new vulnerabilities" ratchet. Every advisory the baseline accepts
 * carries its reason there (all current ones are transitive deps of the
 * pi-coding-agent / opencode / gitlab-ai-provider framework packages; clearing
 * them needs a multi-major upgrade of packages dspi does not control, tracked
 * in FULL-ORDER-AUDIT.md Task Queue S-1).
 *
 * A baseline entry that no longer resolves is reported as RESOLVED (exit 0) —
 * that is the ratchet moving the right way.
 *
 * Usage: node scripts/security-scan.mjs [--update]
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = join(ROOT, 'scripts', 'audit-baseline.txt');
const SEVERITIES = ['moderate', 'high', 'critical'];

// npm audit exits non-zero when advisories exist; that is data, not failure.
const run = spawnSync(
  'npm',
  ['audit', '--json', '--audit-level=moderate', '--cache', join(ROOT, 'tmp', 'npm-cache')],
  { cwd: ROOT, encoding: 'utf8' },
);
if (run.error) throw run.error;
const audit = JSON.parse(run.stdout);

/**
 * auditReportVersion 2 exposes advisories only through `vulnerabilities`:
 * each package lists its `via` sources (objects carry the advisory id/url,
 * strings are just the vulnerable dependency names).
 */
const advisories = [];
for (const [name, vuln] of Object.entries(audit.vulnerabilities ?? {})) {
  if (!SEVERITIES.includes(vuln.severity)) continue;
  for (const via of vuln.via ?? []) {
    if (typeof via === 'object' && via.source) {
      advisories.push({
        key: `${via.source}:${name}:${via.severity ?? vuln.severity}`,
        title: via.title,
        url: via.url,
      });
    }
  }
}
const keys = advisories.map((a) => a.key);

const baselineLines = existsSync(BASELINE)
  ? readFileSync(BASELINE, 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
  : [];

if (process.argv.includes('--update')) {
  const header = `# Accepted advisories (no-new-vulnerabilities ratchet).
# Format: <github advisory id>:<module>:<severity>
# All current entries are transitive framework deps — see FULL-ORDER-AUDIT.md S-1.
`;
  writeFileSync(BASELINE, `${header}${keys.sort().join('\n')}\n`);
  console.log(`baseline updated: ${keys.length} advisories`);
  process.exit(0);
}

const baseline = new Set(baselineLines);
const fresh = [...new Set(keys)].filter((k) => !baseline.has(k));
const resolved = baselineLines.filter((k) => !new Set(keys).has(k));

if (fresh.length > 0) {
  console.error(`SECURITY GATE FAIL — ${fresh.length} new moderate+ advisories:`);
  for (const k of fresh) console.error(`  + ${k}`);
  console.error('  Fix the dependency, or add it to scripts/audit-baseline.txt WITH a reason.');
  process.exit(1);
}

console.log(
  `SECURITY GATE PASS — ${advisories.length} accepted advisories (${resolved.length} resolved since baseline, ratchet improving)`,
);
if (resolved.length > 0) for (const k of resolved) console.log(`  - resolved: ${k}`);
process.exit(0);
