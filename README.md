# qa-toolbox

[![npm version](https://img.shields.io/npm/v/qa-toolbox.svg)](https://www.npmjs.com/package/qa-toolbox)
[![license](https://img.shields.io/npm/l/qa-toolbox.svg)](https://github.com/zhang19991205/qa-toolbox/blob/main/LICENSE)
[![node](https://img.shields.io/node/v/qa-toolbox.svg)](https://nodejs.org/)
[![GitHub](https://img.shields.io/badge/GitHub-zhang19991205%2Fqa--toolbox-181717?logo=github)](https://github.com/zhang19991205/qa-toolbox)

> Full-stack Playwright E2E QA toolkit, anti-false-green semantic sentinels, multi-framework coverage auditor, automated bilingual HTML ledger / executive reporter, and AI Agent Skill.

**[简体中文文档](./README.zh-CN.md)** | [Changelog](https://github.com/zhang19991205/qa-toolbox/blob/main/CHANGELOG.md) | [GitHub Repository](https://github.com/zhang19991205/qa-toolbox)

---

## Why `qa-toolbox`?

Most Playwright starters only click buttons and pass even when critical bugs slip into production:
- **Silent API errors**: Page stays green while an API quietly returns `HTTP 200 { code: 500, msg: "SQLSyntaxErrorException" }`.
- **Fallback image masking field mismatches**: `<img>` does not break (`naturalWidth > 0`), because a wrong API field silently fell back to the default placeholder image (or CSS `background-image` in UniApp `<uni-image>`).
- **Hardcoded static UI text**: Backend updates a ratio from `1.0` to `2.0`, API returns `2.0000`, yet the frontend still displays hardcoded `"Spend 1 = 1 pt"`.
- **Missing first-screen fetch & tab-switch drift**: Initial mount forgets to request an endpoint, displaying a fake `"0"` count until the user switches tabs.
- **Guest login back-stack loop**: Unauthenticated entry redirects to login, logs in, pushes back to target via `navigateTo` instead of `redirectTo`/`replace`, and clicking Back drops the user straight back on the login screen.
- **Coverage blindspots & report churn**: Teams lose track of untested pages/APIs and spend hours assembling reports for leadership.

`qa-toolbox` solves all of these with zero runtime dependencies.

---

## Live Report Previews

Generated directly by `qa-toolbox report` (pure offline HTML with inline SVG charts, dark/light safe, zero external CDN dependencies, one-click PDF print):

### Executive Summary Report (`executive-report.html`)
![Executive Summary Report Preview](https://raw.githubusercontent.com/zhang19991205/qa-toolbox/main/docs/assets/executive-report-zh.png)

### Engineering Test Ledger (`qa-ledger.html`)
![Engineering Ledger Report Preview](https://raw.githubusercontent.com/zhang19991205/qa-toolbox/main/docs/assets/qa-ledger-zh.png)

---

## Quick Start

### Option A: Scaffold a Full-Stack E2E Workspace (3 Minutes)

```bash
# 1. Initialize an isolated E2E workspace (never pollutes app source code)
npx qa-toolbox@latest init --dir ./e2e-tests --lang en-US --with-ci

# 2. Install Playwright in the isolated folder
cd e2e-tests
npm init -y
npm i -D @playwright/test qa-toolbox
npx playwright install chromium

# 3. Verify paths and runtime readiness
npx qa-toolbox doctor
```

### Option B: Install the Bundled AI Agent Skill

Works with Antigravity, Codex, Claude Code, and other Agent Skills-compatible tools:

```bash
# Via qa-toolbox CLI (installs to ~/.agents/skills/qa-toolbox)
npx qa-toolbox@latest install-skill --scope global

# Or directly via Vercel skills CLI
npx skills add zhang19991205/qa-toolbox
```

### Option C: Add Runtime Sentinels to an Existing Playwright Project

```bash
npm i -D qa-toolbox
```

---

## Copy-Pasteable V1.1 Semantic Sentinel Examples

```ts
import {
  attachNetworkSentinel,
  expectInitialRequests,
  assertDomDisplayQuality,
  assertMediaBindings,
  probeDynamicBinding,
  assertHydrationConsistency,
  assertAuthRedirectCleanBackStack,
} from 'qa-toolbox/runtime'
```

### 1. Media Binding & Fallback Placeholder Guard (`assertMediaBindings`)

Catches mismatched image fields even when a valid placeholder loads, including UniApp CSS `background-image` nodes:

```ts
await assertMediaBindings(page, 'Product gallery media', {
  expectedUrls: ['/uploads/sku-real-banner.png'],
  fallbackPatterns: [/default-placeholder|fallback/i],
})
```

### 2. Anti-Hardcode Dynamic Binding Probe (`probeDynamicBinding`)

Temporarily mutates live API responses via `page.route` to prove UI copy is bound dynamically rather than hardcoded:

```ts
await probeDynamicBinding(page, 'Points earn ratio binding', {
  urlPattern: '/api/v1/points/account',
  mutateBody: (body) => {
    body.data.rewardRate = '7.0000'
    return body
  },
  navigate: () => page.goto('/#/pages/service/points-mall'),
  expectText: /7(?:\.0+)?/,
  forbidText: 'Spend 1 = 1 pt',
})
```

### 3. First-Screen Fetch & Tab-Switch Hydration Guard (`expectInitialRequests` + `assertHydrationConsistency`)

Ensures required mount APIs fire immediately and prevents fake `"0"` counters from flipping after switching tabs:

```ts
const sentinel = attachNetworkSentinel(page)
await page.goto('/#/pages/service/points-mall')

await expectInitialRequests(sentinel, ['/api/v1/points/order/list'], 'Points mall mount')

await assertHydrationConsistency(page, 'Exchange record counter', {
  sentinel,
  readMetric: () => page.locator('[data-testid="exchange-count"]').innerText(),
  triggerAction: () => page.getByText('Exchange Records').click(),
})
```

### 4. Guest Auth-Guard Redirect & Clean Back Stack (`assertAuthRedirectCleanBackStack`)

Runs in an unauthenticated guest context to verify clicking Back after login redirect does NOT bounce back to the login screen:

```ts
await assertAuthRedirectCleanBackStack(guestPage, 'Points mall guest redirect', {
  entryUrl: '/#/pages/me/index',
  navigateToProtected: (p) => p.getByText('Points Mall').click(),
  loginUrlPattern: /\/pages\/auth\/login/,
  performLogin: async (p) => {
    await p.getByPlaceholder('Mobile').fill(testMobile)
    await p.getByRole('button', { name: 'Sign In' }).click()
  },
  targetUrlPattern: /\/pages\/service\/points-mall/,
  triggerBack: (p) => p.locator('.nav-back').click(),
  expectedBackUrlPattern: /\/pages\/me\/index/,
})
```

---

## CLI Reference

| Command | Description |
| :--- | :--- |
| `qa-toolbox init` | Scaffold `qa-toolbox.config.mjs`, `playwright.config.ts` (pre-wired reporter), sentinel fixtures & smoke tests (`--with-ci` adds GitHub Actions) |
| `qa-toolbox audit` | Scan all configured `targets` (**Vue 3 / Vite / UniApp / React / Next.js** + custom globs) and output untested pages & APIs |
| `qa-toolbox report` | Render `qa-ledger.html`, `executive-report.html`, and `bug-tickets.md` from `reports/qa-ledger.json` |
| `qa-toolbox doctor` | Check Node version, Playwright availability, and configured target paths |
| `qa-toolbox install-skill` | Install the bundled AI Agent Skill to global `~/.agents/skills/qa-toolbox` or project `.agents/skills/qa-toolbox` |
| `qa-toolbox notify` | Send summary alerts to Feishu, WeCom, Slack, or generic webhooks |

## License

[MIT](./LICENSE)
