# dspi — quality gates (AGENTS.md contract §15)
#
# `make quality` runs every gate that can run locally, in the contract's
# local-verification order: lint → type-check → unit tests → coverage →
# security scan. It does NOT run `npm run build` on purpose: the build
# regenerates the `.generated.ts` files from the live gateways (network) and
# overwrites local work, so it stays a separate, explicit step.
#
# Coverage thresholds live in vite.config.ts (statements/branches/functions/
# lines). The security ratchet lives in scripts/audit-baseline.txt — a NEW
# moderate+ advisory fails the gate until triaged and baselined with a reason.

.PHONY: quality lint typecheck test coverage security

quality: lint typecheck test coverage security

lint:
	npm run lint

typecheck:
	npm run typecheck

test:
	npm test

coverage:
	npm run test:cov

security:
	npm run security:scan
