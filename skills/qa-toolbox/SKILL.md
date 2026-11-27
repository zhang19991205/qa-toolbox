---
name: qa-toolbox
description: >-
  Full-stack E2E QA methodology and Playwright toolkit workflow for single-app or
  multi-target (C-end + Admin) frontend projects. Use when the user asks to design,
  bootstrap, audit coverage, debug, run full-stack end-to-end tests, check silent API
  or UI regressions, or generate executive HTML QA reports.
---

# qa-toolbox — Full-Stack E2E QA Skill

Follow this disciplined workflow whenever setting up or extending end-to-end verification in a frontend or multi-target (Client + Admin) workspace. Never weaken assertions to hide real backend or frontend defects.

## Step 1: Project Reconnaissance (Zero Guesswork)
1. Identify all frontend targets (e.g., Client H5/App, PC Admin, API layers) and locate routing/page files and API modules.
2. Scaffold an isolated E2E directory using `npx qa-toolbox init --dir ./e2e-tests` (do NOT pollute business source code).
3. Run `npx qa-toolbox audit` to list discovered pages and API endpoints automatically before writing specs.

## Step 2: Backend Gatekeeper Alignment (Full-Stack Mode)
If SMS login, captcha, third-party payment callbacks, or courier/SMS rate limits block automated end-to-end flows, share [backend-e2e-contract.md](./references/backend-e2e-contract.md) with the backend engineer before writing transaction specs. Ensure all four safety gates (`dev/test` profile only, explicit toggle, `X-E2E-Secret` header, test-whitelist-only scope) are respected.

## Step 3: Layered Test Execution Rhythm (Anti-Churn)
Do NOT write exhaustive P4+ tests while schemas change daily. Advance strictly in layers:
- **Smoke**: Reachability, `attachNetworkSentinel` (HTTP >= 400 + business code != 200/0), and `assertDomDisplayQuality`.
- **P0 (Core Happy Paths)**: Auth/refresh, primary purchase/creation flows, status alignment across targets.
- **P1 (Secondary & Reverse Flows)**: Refunds, secondary business loops, content publishing.
- **P2 (Risk, Semantic Fidelity & Concurrency)**: Price/parameter tamper guards, `stock=1` concurrency lock, cross-user IDOR isolation, UI workspace patrol, PLUS the 4 anti-false-green semantic checks (`assertMediaBindings`, `probeDynamicBinding`, `expectInitialRequests` + `assertHydrationConsistency`, and `assertAuthRedirectCleanBackStack`).
- **P3+ (Depth & Zero-Blindspot Audit)**: Multi-item rounding/proration, rollback consistency, full-page DOM quality (NaN/undefined/broken images/fallback placeholders/responsive overflow), file upload/export, and remaining write/sub-tab endpoints.

## Step 4: Mandatory Execution Rules
Read [qa-iron-laws.md](./references/qa-iron-laws.md) strictly:
1. **Frontend-Source-First Rule**: Before calling any write API in tests, inspect the actual frontend component/page submission code and mirror its exact payload shape.
2. **Zero-Pollution Data Hygiene**: Deletable resources must be deleted in `finally`; non-deletable configs must reuse fixed idempotent codes and be disabled in `finally`; shared settings/prices must be backed up and restored in `finally`.
3. **Strict Failure Fidelity**: When backend APIs fail or return invalid states, assert strictly and preserve the failure in reports/bug tickets rather than softening assertions.
4. **Anti-False-Green Semantic Gates**: Never settle for "page rendered without 500s". Enforce media field/fallback checks, dynamic-value mutation probes against hardcoded text, initial-mount request contracts, and clean guest login back-stack audits.

## Step 5: Report & Audit Closure
After tests finish (`npx playwright test` with `qa-toolbox/reporter`):
1. Run `npx qa-toolbox audit` to verify remaining untested pages/APIs.
2. Run `npx qa-toolbox report` (or inspect auto-generated output) to deliver:
   - `reports/qa-ledger.html` (engineering breakdown & round history)
   - `reports/executive-report.html` (printable executive summary)
   - `reports/bug-tickets.md` (copy-pasteable defect list)
