import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { auditCoverage } from '../src/recon/audit-coverage.mjs'
import { buildAllReports } from '../src/report/index.mjs'
import { buildWebhookPayload } from '../src/report/notify-webhook.mjs'
import QaToolboxReporter, { mergeLedgerRun } from '../src/reporter/index.mjs'
import {
  assertAuthRedirectCleanBackStack,
  assertDomDisplayQuality,
  assertHydrationConsistency,
  assertMediaBindings,
  attachNetworkSentinel,
  collectRenderedMediaUrls,
  expectInitialRequests,
  extractPageItems,
  probeDynamicBinding,
  qaMeta,
  sendJsonRequest,
} from '../src/runtime/index.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PKG_ROOT = path.resolve(__dirname, '..')
const CLI_PATH = path.join(PKG_ROOT, 'bin', 'qa-toolbox.mjs')
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u

function mkTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

async function resolvePlaywright() {
  if (process.env.QA_TOOLBOX_PLAYWRIGHT_ENTRY && fs.existsSync(process.env.QA_TOOLBOX_PLAYWRIGHT_ENTRY)) {
    return import(pathToFileURL(process.env.QA_TOOLBOX_PLAYWRIGHT_ENTRY).href)
  }
  try {
    return await import('playwright')
  }
  catch {
    return null
  }
}

test('CLI init scaffolds isolated workspace + CI workflow without overwriting existing files', () => {
  const ws = mkTempDir('qa-toolbox-init-')
  try {
    const out1 = execFileSync(process.execPath, [CLI_PATH, 'init', '--dir', './e2e', '--lang', 'en-US', '--with-ci'], {
      cwd: ws,
      encoding: 'utf8',
    })
    assert.match(out1, /Created\/Updated/)
    assert.equal(fs.existsSync(path.join(ws, 'e2e', 'qa-toolbox.config.mjs')), true)
    assert.equal(fs.existsSync(path.join(ws, 'e2e', 'playwright.config.ts')), true)
    assert.equal(fs.existsSync(path.join(ws, 'e2e', 'tests', 'fixtures.ts')), true)
    assert.equal(fs.existsSync(path.join(ws, 'e2e', 'tests', 'smoke', '00-smoke.spec.ts')), true)
    assert.equal(fs.existsSync(path.join(ws, '.github', 'workflows', 'qa-toolbox.yml')), true)

    const cfgTxt = fs.readFileSync(path.join(ws, 'e2e', 'qa-toolbox.config.mjs'), 'utf8')
    assert.match(cfgTxt, /lang:\s*'en-US'/)

    // Sentinel edit should survive re-init without --force
    fs.appendFileSync(path.join(ws, 'e2e', 'qa-toolbox.config.mjs'), '\n// keep-me\n')
    execFileSync(process.execPath, [CLI_PATH, 'init', '--dir', './e2e'], { cwd: ws, encoding: 'utf8' })
    const cfgAfter = fs.readFileSync(path.join(ws, 'e2e', 'qa-toolbox.config.mjs'), 'utf8')
    assert.match(cfgAfter, /keep-me/)
  }
  finally {
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('auditCoverage discovers multi-target Vue + Next.js pages and APIs accurately', async () => {
  const ws = mkTempDir('qa-toolbox-audit-')
  try {
    // Vue 3 target
    const vueViews = path.join(ws, 'admin-web', 'src', 'views')
    const vueApi = path.join(ws, 'admin-web', 'src', 'api')
    fs.mkdirSync(vueViews, { recursive: true })
    fs.mkdirSync(vueApi, { recursive: true })
    fs.writeFileSync(path.join(vueViews, 'Orders.vue'), '<template>Orders</template>')
    fs.writeFileSync(path.join(vueViews, 'Settings.vue'), '<template>Settings</template>')
    fs.writeFileSync(
      path.join(vueApi, 'order.ts'),
      `export function listOrders() { return request({ url: '/admin/orders', method: 'get' }) }\nexport function deleteOrder() { return request({ url: '/admin/orders/delete', method: 'delete' }) }\n`,
    )

    // Next.js target
    const nextDash = path.join(ws, 'client-web', 'src', 'app', 'dashboard')
    const nextApi = path.join(ws, 'client-web', 'src', 'api')
    fs.mkdirSync(nextDash, { recursive: true })
    fs.mkdirSync(nextApi, { recursive: true })
    fs.writeFileSync(path.join(nextDash, 'page.tsx'), 'export default function Page() { return null }')
    fs.writeFileSync(
      path.join(nextApi, 'user.ts'),
      `export async function getProfile() { return http.get('/api/v1/user/profile') }\n`,
    )

    // E2E tests covering Orders.vue (/Orders) + /admin/orders
    const e2eTests = path.join(ws, 'e2e', 'tests')
    fs.mkdirSync(e2eTests, { recursive: true })
    fs.writeFileSync(
      path.join(e2eTests, 'smoke.spec.ts'),
      `await page.goto('/Orders'); await api.get('/admin/orders');`,
    )

    const result = await auditCoverage(
      {
        testDir: './e2e/tests',
        targets: [
          { id: 'admin', name: 'Admin', framework: 'auto', rootDir: './admin-web/src' },
          { id: 'client', name: 'Client', framework: 'auto', rootDir: './client-web/src' },
        ],
      },
      ws,
    )

    assert.equal(result.summary.targets, 2)
    assert.equal(result.summary.pagesTotal, 3)
    assert.equal(result.summary.pagesCovered, 1)
    assert.equal(result.summary.apisTotal, 3)
    assert.equal(result.summary.apisCovered, 1)

    const adminTarget = result.targets.find((t) => t.id === 'admin')
    assert.equal(adminTarget.framework, 'vue3')
    assert.deepEqual(adminTarget.untestedPages, ['/Settings'])

    const clientTarget = result.targets.find((t) => t.id === 'client')
    assert.equal(clientTarget.framework, 'nextjs')
    assert.deepEqual(clientTarget.untestedPages, ['/dashboard'])
  }
  finally {
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('Reporter merges rounds incrementally & buildAllReports renders clean zh-CN/en-US outputs without Emojis', async () => {
  const ws = mkTempDir('qa-toolbox-rep-')
  try {
    const reportsDir = path.join(ws, 'reports')
    const cfg = {
      lang: 'zh-CN',
      targets: [{ id: 'web', name: 'Demo Web' }],
      report: {
        outDir: reportsDir,
        ledgerFile: 'qa-ledger.json',
        projectName: 'Demo Commerce',
        endpointsSummary: 'Web http://localhost:3000',
        unitTestSummary: '12/12 passed',
      },
    }

    // Round 1: Case 1 pass, Case 2 fail
    const ledgerR1 = mergeLedgerRun(
      null,
      [
        {
          moduleId: 'MOD-01',
          moduleName: 'Auth',
          domain: 'trade',
          caseObj: {
            id: 'C-01',
            suite: 'smoke',
            suiteLabel: 'Smoke',
            title: 'Login OK',
            steps: ['Submit credentials'],
            status: 'pass',
            statusLabel: '已通过',
            statusLabelEn: 'Passed',
            duration: '1.2s',
            issueRefs: [],
            note: 'OK',
            errorDetail: '',
            specPath: 'tests/smoke.spec.ts:5',
          },
        },
        {
          moduleId: 'MOD-02',
          moduleName: 'Orders',
          domain: 'risk',
          caseObj: {
            id: 'C-02',
            suite: 'p0',
            suiteLabel: 'P0',
            title: 'Create order',
            steps: ['Call /orders'],
            status: 'fail',
            statusLabel: '待修复',
            statusLabelEn: 'Failed',
            duration: '0.9s',
            issueRefs: ['ISS-1'],
            note: '500 DB error',
            errorDetail: '\x1b[31mError: HTTP 500 SQL exception\x1b[0m',
            specPath: 'tests/orders.spec.ts:12',
          },
        },
      ],
      cfg,
      { durationMs: 2100 },
    )
    ledgerR1.issues.push({
      id: 'ISS-1',
      category: 'Backend Bug',
      round: 'Round 1',
      symptom: '500 SQL exception on /orders',
      resolution: 'Pending backend fix',
      caseRefs: ['C-02'],
      open: true,
    })

    // Round 2: Re-run ONLY C-02 and now pass -> C-01 must remain preserved!
    const ledgerR2 = mergeLedgerRun(
      ledgerR1,
      [
        {
          moduleId: 'MOD-02',
          moduleName: 'Orders',
          domain: 'risk',
          caseObj: {
            id: 'C-02',
            suite: 'p0',
            suiteLabel: 'P0',
            title: 'Create order',
            steps: ['Call /orders'],
            status: 'pass',
            statusLabel: '已通过',
            statusLabelEn: 'Passed',
            duration: '1.0s',
            issueRefs: ['ISS-1'],
            note: 'Fixed',
            errorDetail: '',
            specPath: 'tests/orders.spec.ts:12',
          },
        },
      ],
      cfg,
      { durationMs: 1000 },
    )

    assert.equal(ledgerR2.rounds.length, 2)
    assert.equal(ledgerR2.modules.length, 2)
    assert.match(ledgerR2.meta.baseline, /2\/2/)

    const ledgerPath = path.join(reportsDir, 'qa-ledger.json')
    fs.mkdirSync(reportsDir, { recursive: true })
    fs.writeFileSync(ledgerPath, JSON.stringify(ledgerR2, null, 2), 'utf8')

    // Generate zh-CN and en-US reports
    for (const lang of ['zh-CN', 'en-US']) {
      const subDir = path.join(reportsDir, lang)
      const built = await buildAllReports({ ledgerPath, outDir: subDir, lang, cwd: ws })
      const ledgerHtml = fs.readFileSync(built.ledgerHtmlPath, 'utf8')
      const execHtml = fs.readFileSync(built.executiveHtmlPath, 'utf8')
      const bugsMd = fs.readFileSync(built.bugTicketsPath, 'utf8')

      assert.equal(EMOJI_RE.test(ledgerHtml), false, `Emoji leaked in ${lang} ledger HTML`)
      assert.equal(EMOJI_RE.test(execHtml), false, `Emoji leaked in ${lang} exec HTML`)
      assert.match(execHtml, /2 \/ 2/)
      assert.match(bugsMd, /Failed Cases Count: 0/)
    }

    // Also test bug-tickets when R1 still failing
    const r1Path = path.join(reportsDir, 'r1.json')
    fs.writeFileSync(r1Path, JSON.stringify(ledgerR1, null, 2), 'utf8')
    const builtFail = await buildAllReports({ ledgerPath: r1Path, outDir: path.join(reportsDir, 'r1'), lang: 'en-US', cwd: ws })
    const r1Bugs = fs.readFileSync(builtFail.bugTicketsPath, 'utf8')
    assert.match(r1Bugs, /Failed Cases Count: 1/)
    assert.match(r1Bugs, /HTTP 500 SQL exception/)
    assert.equal(r1Bugs.includes('\x1b['), false, 'ANSI codes must be stripped from bug tickets')

    // Test webhook payloads
    const feishu = buildWebhookPayload({ provider: 'feishu', ledger: ledgerR2, lang: 'zh-CN' })
    const wecom = buildWebhookPayload({ provider: 'wecom', ledger: ledgerR2, lang: 'zh-CN' })
    const slack = buildWebhookPayload({ provider: 'slack', ledger: ledgerR2, lang: 'en-US' })
    assert.equal(feishu.msg_type, 'text')
    assert.equal(wecom.msgtype, 'markdown')
    assert.match(slack.text, /2\/2/)

    // Quick extractPageItems & qaMeta sanity
    assert.equal(extractPageItems({ rows: [{ id: 1 }], total: 1 }).items.length, 1)
    const fakeInfo = { annotations: [] }
    qaMeta(fakeInfo, { id: 'X-1', domain: 'ops' })
    assert.equal(fakeInfo.annotations.length, 1)
  }
  finally {
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('Real browser check (Edge): NetworkSentinel, DomAudit, and rendered HTML reports', async (t) => {
  const pw = await resolvePlaywright()
  if (!pw?.chromium) {
    t.skip('Playwright runtime not passed via QA_TOOLBOX_PLAYWRIGHT_ENTRY or local node_modules')
    return
  }

  const ws = mkTempDir('qa-toolbox-e2e-')
  const server = http.createServer((req, res) => {
    if (req.url === '/clean') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end('<!doctype html><html><body><main><h1>Clean Page</h1><p>Price: 500.00</p></main></body></html>')
      return
    }
    if (req.url === '/dirty') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end('<!doctype html><html><body><main>Total: NaN</main></body></html>')
      return
    }
    if (req.url === '/api/silent-500') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ code: 500, msg: 'SQLSyntaxErrorException simulated' }))
      return
    }
    if (req.url === '/silent-page') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html><html><body><div>Loaded</div><script>fetch('/api/silent-500').then(r=>r.json()).then(()=>{window.__done=true;});</script></body></html>`)
      return
    }
    res.writeHead(404)
    res.end('Not Found')
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const browser = await pw.chromium.launch({ channel: 'msedge', headless: true })

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()

    // 1. DomAudit clean & dirty detection
    await page.goto(`http://127.0.0.1:${port}/clean`, { waitUntil: 'domcontentloaded' })
    await assertDomDisplayQuality(page, 'Clean test page', { checkOverflow: true, viewports: [1440, 480] })

    await page.goto(`http://127.0.0.1:${port}/dirty`, { waitUntil: 'domcontentloaded' })
    await assert.rejects(() => assertDomDisplayQuality(page, 'Dirty test page'), /Dirty placeholder "NaN"/)

    // 2. NetworkSentinel catching HTTP 200 { code: 500 } silent failure
    const sentinel = attachNetworkSentinel(page, { successCodes: [0, 200] })
    await page.goto(`http://127.0.0.1:${port}/silent-page`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => window.__done === true)
    await sentinel.waitSettled()
    assert.equal(sentinel.getFailures().length, 1)
    assert.match(sentinel.getFailures()[0].reason, /SQLSyntaxErrorException simulated/)
    sentinel.detach()

    // 3. Render HTML reports and verify 0 errors & 0px overflow at 1440px and 480px
    const repPath = path.join(ws, 'qa-ledger.json')
    fs.writeFileSync(
      repPath,
      JSON.stringify({
        meta: { project: 'QA-Toolbox Demo', updatedAt: '2026-11-27', baseline: '2/2 passed', browser: 'Edge', endpoints: 'Demo', unitSummary: '10/10' },
        rounds: [{ id: 'Round 1', date: '2026-11-27 16:00', scope: 'All', result: '2/2', summary: 'All OK' }],
        modules: [
          {
            id: 'MOD-01',
            name: 'Smoke & Sentinel',
            scope: 'Verify clean boot & silent API errors.',
            domain: 'ui',
            cases: [
              { id: 'T-01', suite: 'smoke', suiteLabel: 'Smoke', title: 'Clean boot', steps: ['Visit /'], status: 'pass', statusLabel: '已通过', statusLabelEn: 'Passed', duration: '0.5s', specPath: 'smoke.spec.ts:1' },
            ],
          },
        ],
        issues: [],
      }),
    )
    const built = await buildAllReports({ ledgerPath: repPath, outDir: ws, lang: 'zh-CN', cwd: ws })

    for (const file of [built.ledgerHtmlPath, built.executiveHtmlPath]) {
      const pErrors = []
      const cErrors = []
      const auditPage = await browser.newPage({ viewport: { width: 1440, height: 900 } })
      auditPage.on('pageerror', (e) => pErrors.push(String(e)))
      auditPage.on('console', (m) => { if (m.type() === 'error') cErrors.push(m.text()) })

      await auditPage.goto(pathToFileURL(file).href, { waitUntil: 'domcontentloaded' })
      await auditPage.waitForTimeout(150)
      await auditPage.setViewportSize({ width: 480, height: 844 })
      await auditPage.waitForTimeout(150)
      const overflow480 = await auditPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

      assert.equal(pErrors.length, 0, `pageerror on ${file}: ${pErrors.join('; ')}`)
      assert.equal(cErrors.length, 0, `console.error on ${file}: ${cErrors.join('; ')}`)
      assert.equal(overflow480 <= 0, true, `Mobile overflow on ${file}: ${overflow480}px`)
      await auditPage.close()
    }

    await context.close()
  }
  finally {
    await browser.close()
    server.close()
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('Real browser check (Edge): V1.1 Semantic Sentinels catch fallback images, hardcoded copy, missing initial fetch, and login back-stack loops', async (t) => {
  const pw = await resolvePlaywright()
  if (!pw?.chromium) {
    t.skip('Playwright runtime not passed via QA_TOOLBOX_PLAYWRIGHT_ENTRY or local node_modules')
    return
  }

  const PNG_1X1 = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64',
  )

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, 'http://127.0.0.1')
    const pathname = reqUrl.pathname

    if (pathname === '/img/fallback-default.png' || pathname === '/img/item-real-99.png') {
      res.writeHead(200, { 'Content-Type': 'image/png' })
      res.end(PNG_1X1)
      return
    }

    if (pathname === '/api/points/account') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({
        code: 200,
        msg: 'success',
        data: { balancePoints: 1500, pointsCashRate: '0.0010', rewardRate: '2.0000' },
      }))
      return
    }

    if (pathname === '/api/points/orders') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({
        code: 200,
        msg: 'success',
        total: 3,
        rows: [{ id: 1 }, { id: 2 }, { id: 3 }],
      }))
      return
    }

    if (pathname === '/media-buggy') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html><html><body>
        <img src="/img/fallback-default.png" width="80" height="80" alt="fallback" />
        <uni-image><div style="width:80px;height:80px;background-image:url('/img/fallback-default.png')"></div></uni-image>
      </body></html>`)
      return
    }

    if (pathname === '/media-fixed') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html><html><body>
        <img src="/img/item-real-99.png" width="80" height="80" alt="real" />
        <uni-image><div style="width:80px;height:80px;background-image:url('/img/item-real-99.png')"></div></uni-image>
      </body></html>`)
      return
    }

    if (pathname === '/media-bg-only') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html><html><body>
        <p>UniApp background image only</p>
        <uni-image><div style="width:80px;height:80px;background-image:url('/img/item-real-99.png')"></div></uni-image>
      </body></html>`)
      return
    }

    if (pathname === '/points-buggy') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html><html><body>
        <div id="rate">Loading...</div>
        <script>
          fetch('/api/points/account').then(r => r.json()).then(() => {
            document.getElementById('rate').textContent = 'Spend 1 = 1 pts';
          });
        </script>
      </body></html>`)
      return
    }

    if (pathname === '/points-fixed') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html><html><body>
        <div id="rate">Loading...</div>
        <script>
          fetch('/api/points/account').then(r => r.json()).then((j) => {
            document.getElementById('rate').textContent = 'Spend 1 = ' + j.data.rewardRate + ' pts';
          });
        </script>
      </body></html>`)
      return
    }

    if (pathname === '/orders-buggy') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html><html><body>
        <div>Records (<span id="cnt">0</span>)</div>
        <button id="tab-rec">Exchange Records</button>
        <script>
          document.getElementById('tab-rec').addEventListener('click', () => {
            fetch('/api/points/orders?pageNum=1&pageSize=50').then(r => r.json()).then((d) => {
              document.getElementById('cnt').textContent = String(d.total);
            });
          });
        </script>
      </body></html>`)
      return
    }

    if (pathname === '/orders-fixed') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html><html><body>
        <div>Records (<span id="cnt">0</span>)</div>
        <button id="tab-rec">Exchange Records</button>
        <script>
          function loadOrders() {
            return fetch('/api/points/orders?pageNum=1&pageSize=50').then(r => r.json()).then((d) => {
              document.getElementById('cnt').textContent = String(d.total);
              window.__ordersReady = true;
            });
          }
          loadOrders();
          document.getElementById('tab-rec').addEventListener('click', loadOrders);
        </script>
      </body></html>`)
      return
    }

    if (pathname === '/spa') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html><html><body>
        <div id="app"></div>
        <script>
          window.__authed = false;
          function getParams() { return new URLSearchParams(location.search); }
          function render() {
            const p = getParams();
            const mode = p.get('mode') || 'buggy';
            const route = p.get('route') || 'me';
            const app = document.getElementById('app');
            if (route === 'me') {
              app.innerHTML = '<h1>Me Page</h1><button id="go-points">Points Mall</button>';
              document.getElementById('go-points').onclick = () => {
                if (!window.__authed) {
                  history.pushState({}, '', '/spa?mode=' + mode + '&route=login&redirect=points');
                } else {
                  history.pushState({}, '', '/spa?mode=' + mode + '&route=points');
                }
                render();
              };
            } else if (route === 'login') {
              app.innerHTML = '<h1>Login Page</h1><button id="do-login">Confirm Login</button>';
              document.getElementById('do-login').onclick = () => {
                window.__authed = true;
                const nextUrl = '/spa?mode=' + mode + '&route=points';
                if (mode === 'fixed') {
                  history.replaceState({}, '', nextUrl);
                } else {
                  history.pushState({}, '', nextUrl);
                }
                render();
              };
            } else if (route === 'points') {
              app.innerHTML = '<h1>Points Mall</h1><button id="back-btn">Back</button>';
              document.getElementById('back-btn').onclick = () => history.back();
            }
          }
          window.addEventListener('popstate', render);
          render();
        </script>
      </body></html>`)
      return
    }

    res.writeHead(404)
    res.end('Not Found')
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const baseUrl = `http://127.0.0.1:${port}`
  const browser = await pw.chromium.launch({ channel: 'msedge', headless: true })

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()

    // 1. Media Binding & Fallback Image Guard
    await page.goto(`${baseUrl}/media-buggy`, { waitUntil: 'domcontentloaded' })
    await assert.rejects(
      () => assertMediaBindings(page, 'Buggy media', {
        expectedUrls: ['/img/item-real-99.png'],
        fallbackPatterns: [/fallback-default/i],
        timeoutMs: 600,
      }),
      /Media binding audit failed: Fallback\/placeholder image rendered/i,
    )
    await assert.rejects(
      () => assertDomDisplayQuality(page, 'Buggy DOM fallback guard', {
        allowEmptyText: true,
        fallbackImagePatterns: [/fallback-default/i],
      }),
      /Fallback\/placeholder image detected/i,
    )

    await page.goto(`${baseUrl}/media-fixed`, { waitUntil: 'domcontentloaded' })
    const mediaRes = await assertMediaBindings(page, 'Fixed media', {
      expectedUrls: ['/img/item-real-99.png'],
      fallbackPatterns: [/fallback-default/i],
      timeoutMs: 2000,
    })
    assert.deepEqual(mediaRes.matchedUrls, ['/img/item-real-99.png'])

    await page.goto(`${baseUrl}/media-bg-only`, { waitUntil: 'domcontentloaded' })
    const collected = await collectRenderedMediaUrls(page)
    assert.equal(collected.urls.some((u) => u.includes('/img/item-real-99.png')), true)
    await assertMediaBindings(page, 'Fixed bg-image only media', {
      expectedUrls: ['/img/item-real-99.png'],
      fallbackPatterns: [/fallback-default/i],
      timeoutMs: 1500,
    })

    // 2. Dynamic Binding Probe (Hardcoded static copy detector)
    await assert.rejects(
      () => probeDynamicBinding(page, 'Buggy hardcoded ratio', {
        urlPattern: '/api/points/account',
        mutateBody: (body) => {
          body.data.rewardRate = '7.0000'
          return body
        },
        navigate: () => page.goto(`${baseUrl}/points-buggy`, { waitUntil: 'domcontentloaded' }),
        expectText: '7.0000',
        forbidText: 'Spend 1 = 1 pts',
        timeoutMs: 700,
      }),
      /Hardcoded or stale UI detected/,
    )

    const probeRes = await probeDynamicBinding(page, 'Fixed dynamic ratio', {
      urlPattern: '/api/points/account',
      mutateBody: (body) => {
        body.data.rewardRate = '7.0000'
        return body
      },
      navigate: () => page.goto(`${baseUrl}/points-fixed`, { waitUntil: 'domcontentloaded' }),
      expectText: '7.0000',
      forbidText: 'Spend 1 = 1 pts',
      timeoutMs: 2000,
    })
    assert.equal(probeRes.interceptCount, 1)

    // Verify route cleanup restored normal backend value ('2.0000')
    await page.goto(`${baseUrl}/points-fixed`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.getElementById('rate')?.textContent?.includes('2.0000'))

    // 3. Initial Requests Contract + Hydration Drift Guard
    const sentinel = attachNetworkSentinel(page, { successCodes: [0, 200] })
    await page.goto(`${baseUrl}/orders-buggy`, { waitUntil: 'domcontentloaded' })
    await assert.rejects(
      () => expectInitialRequests(sentinel, ['/api/points/orders'], 'Buggy initial orders', { timeoutMs: 450 }),
      /Missing 1 required initial\/expected request\(s\)/,
    )
    await assert.rejects(
      () => assertHydrationConsistency(page, 'Buggy hydration drift', {
        readMetric: () => page.locator('#cnt').innerText(),
        triggerAction: () => page.click('#tab-rec'),
        settleMs: 250,
      }),
      /First-screen hydration drift detected/i,
    )

    sentinel.clear()
    await page.goto(`${baseUrl}/orders-fixed`, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => window.__ordersReady === true)
    await expectInitialRequests(sentinel, [{ url: '/api/points/orders', method: 'GET' }], 'Fixed initial orders', { timeoutMs: 2000 })
    const hydRes = await assertHydrationConsistency(page, 'Fixed hydration', {
      sentinel,
      requiredInitialRequests: ['/api/points/orders'],
      readMetric: () => page.locator('#cnt').innerText(),
      expectedValue: '3',
      triggerAction: () => page.click('#tab-rec'),
      settleMs: 200,
      timeoutMs: 2000,
    })
    assert.equal(hydRes.initialValue, '3')
    assert.equal(hydRes.afterValue, '3')
    sentinel.detach()

    // 4. Guest Auth-Guard Redirect & Back-Stack Loop Detector
    const guestBuggyCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const guestBuggyPage = await guestBuggyCtx.newPage()
    await assert.rejects(
      () => assertAuthRedirectCleanBackStack(guestBuggyPage, 'Buggy login back-stack', {
        entryUrl: `${baseUrl}/spa?mode=buggy&route=me`,
        navigateToProtected: (p) => p.click('#go-points'),
        loginUrlPattern: /route=login/,
        performLogin: (p) => p.click('#do-login'),
        targetUrlPattern: /route=points/,
        triggerBack: (p) => p.click('#back-btn'),
        expectedBackUrlPattern: /route=me/,
        settleMs: 200,
      }),
      /Auth redirect back-stack pollution detected/i,
    )
    await guestBuggyCtx.close()

    const guestFixedCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const guestFixedPage = await guestFixedCtx.newPage()
    const stackRes = await assertAuthRedirectCleanBackStack(guestFixedPage, 'Fixed login back-stack', {
      entryUrl: `${baseUrl}/spa?mode=fixed&route=me`,
      navigateToProtected: (p) => p.click('#go-points'),
      loginUrlPattern: /route=login/,
      performLogin: (p) => p.click('#do-login'),
      targetUrlPattern: /route=points/,
      triggerBack: (p) => p.click('#back-btn'),
      expectedBackUrlPattern: /route=me/,
      settleMs: 200,
    })
    assert.match(stackRes.loginUrl, /route=login/)
    assert.match(stackRes.targetUrl, /route=points/)
    assert.match(stackRes.afterBackUrl, /route=me/)
    await guestFixedCtx.close()

    await context.close()
  }
  finally {
    await browser.close()
    server.close()
  }
})
