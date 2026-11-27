# Changelog

All notable changes to `qa-toolbox` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-11-27

### Added
- **Four Anti-False-Green Semantic Sentinels (`qa-toolbox/runtime`)**:
  - `collectRenderedMediaUrls` & `assertMediaBindings`: inspects both `<img>` and CSS `background-image` (including UniApp `<uni-image>`) against expected API asset URLs while banning fallback placeholder images (`fallbackImagePatterns`).
  - `probeDynamicBinding`: intercepts API responses via `page.route()`, mutates config/rate/rule values on the fly, and asserts DOM copy updates accordingly instead of keeping hardcoded static strings.
  - `expectInitialRequests` & `networkSentinel.assertRequestsFiredAsync`: records all non-ignored requests so specs can enforce first-screen mount API contracts and catch pages that only fetch after tab switching.
  - `assertHydrationConsistency`: compares initial rendered badges/counts against post-interaction states to detect stale `"0"` initial hydration bugs.
  - `assertAuthRedirectCleanBackStack`: validates guest route protection -> login redirect -> target arrival -> back navigation without bouncing back into the login screen.
- **Upgraded AI Agent Skill**: Added Section 5 ("Four Mandatory Semantic Fidelity Gates") to `skills/qa-toolbox/references/qa-iron-laws.md` and updated `skills/qa-toolbox/SKILL.md`.
- **TypeScript & Config Updates**: Added `fallbackImagePatterns` to `domAudit` defaults/starter config and full type definitions for all V1.1 APIs.

## [1.0.0] - 2026-11-27

### Added
- Initial public release of `qa-toolbox`:
  - `attachNetworkSentinel`: catches silent `HTTP >= 400`, non-success business JSON envelopes, and slow API warnings.
  - `assertDomDisplayQuality`: checks for `NaN`/`undefined`/`Invalid Date`, broken images, and multi-viewport horizontal overflow.
  - `auditCoverage` (`qa-toolbox audit`): multi-target, multi-framework (Vue 3, Vite, UniApp, React, Next.js) untested page & API discovery.
  - `QaToolboxReporter` & `buildAllReports` (`qa-toolbox report`): incremental ledger JSON merging plus bilingual `qa-ledger.html`, `executive-report.html`, and `bug-tickets.md`.
  - CLI (`init`, `audit`, `report`, `doctor`, `install-skill`, `notify`), CI templates, and bundled AI Agent Skill.
