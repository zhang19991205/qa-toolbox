import { getMessages } from './i18n.mjs'

function safeJsonForHtml(obj) {
  return JSON.stringify(obj, null, 2).replace(/</g, '\\u003c')
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function renderExecutiveHtml(ledger, lang = 'zh-CN') {
  const t = getMessages(lang)
  const meta = ledger.meta || {}
  const modules = ledger.modules || []
  const issues = ledger.issues || []
  const rounds = ledger.rounds || []

  const allCases = modules.flatMap((m) => m.cases || [])
  const e2eCases = allCases.filter((c) => c.suite !== 'unit')
  const passedCases = e2eCases.filter((c) => c.status === 'pass')
  const failedCases = e2eCases.filter((c) => c.status === 'fail')
  const totalE2e = e2eCases.length
  const passPct = totalE2e > 0 ? Math.round((passedCases.length / totalE2e) * 100) : 0
  const dashOffset = (289.027 * (1 - passPct / 100)).toFixed(2)

  // Breakdown by suite
  const suiteMap = new Map()
  for (const c of e2eCases) {
    const s = c.suite || 'default'
    const entry = suiteMap.get(s) || { name: s, total: 0, passed: 0 }
    entry.total++
    if (c.status === 'pass') entry.passed++
    suiteMap.set(s, entry)
  }

  const suiteBars = [...suiteMap.values()]
    .map((s) => {
      const pct = totalE2e > 0 ? Math.max(6, Math.round((s.total / totalE2e) * 100)) : 10
      const ok = s.passed === s.total
      return `<div class="bar-item"><span class="bar-name">${escapeHtml(s.name)}</span><div class="bar-track"><div class="bar-fill ${ok ? '' : 'bar-fill--red'}" style="width:${pct}%"></div></div><span class="bar-val">${s.passed}/${s.total}</span></div>`
    })
    .join('')

  const modRowsData = modules.map((m) => {
    const cases = m.cases || []
    const passCnt = cases.filter((c) => c.status === 'pass').length
    return {
      id: m.id,
      name: m.name,
      domain: m.domain || 'trade',
      domainLabel: t.domainLabels[m.domain] || m.domain || '-',
      summary: m.scope || cases.map((c) => c.title).slice(0, 2).join('; '),
      passedText: `${passCnt} / ${cases.length}`,
      allPassed: passCnt === cases.length && cases.length > 0,
    }
  })

  const openDefects = failedCases.slice(0, 6)
  const title = `${meta.project || 'Project'} · ${t.execTitleSuffix}`

  const verdictText =
    lang === 'en-US'
      ? `Executed ${rounds.length} regression round(s) across ${modules.length} module(s): ${passedCases.length} / ${totalE2e} E2E cases passed (${passPct}%), with ${failedCases.length} open failure(s).`
      : `已完成 ${rounds.length} 轮端到端联调与自动化验证，覆盖 ${modules.length} 个业务模块：${passedCases.length} / ${totalE2e} 项用例通过（通过率 ${passPct}%），当前剩余 ${failedCases.length} 项待修复缺陷。`

  const domainButtons = [
    ['ALL', `${t.allFilter} (${modules.length})`],
    ['trade', t.domainLabels.trade],
    ['risk', t.domainLabels.risk],
    ['ops', t.domainLabels.ops],
    ['ui', t.domainLabels.ui],
  ]

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      --bg-canvas: #F7F6F3;
      --bg-surface: #FFFFFF;
      --bg-subtle: #FBFBFA;
      --bg-head: #F4F3EF;
      --border: #EAEAEA;
      --border-strong: #D6D5D0;
      --ink: #2F3437;
      --ink-strong: #1F2326;
      --ink-muted: #6E6D69;
      --accent-dark: #111111;
      --pass-bg: #EDF3EC;
      --pass-ink: #346538;
      --fail-bg: #FDEBEC;
      --fail-ink: #9F2F2D;
      --warn-bg: #FBF3DB;
      --warn-ink: #956400;
      --info-bg: #E1F3FE;
      --info-ink: #1F6C9F;
      --font-serif: "Songti SC", "Noto Serif SC", Georgia, serif;
      --font-sans: "PingFang SC", "Microsoft YaHei UI", "Helvetica Neue", Arial, sans-serif;
      --font-mono: "SF Mono", Consolas, "JetBrains Mono", monospace;
    }
    *, *::before, *::after { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg-canvas);
      color: var(--ink);
      font-family: var(--font-sans);
      font-size: 15px;
      line-height: 1.65;
    }
    .mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
    .tabular { font-variant-numeric: tabular-nums; }
    .topbar {
      background: rgba(255,255,255,0.94);
      border-bottom: 1px solid var(--border);
      position: sticky;
      top: 0;
      z-index: 20;
    }
    .topbar-inner {
      max-width: 1100px;
      margin: 0 auto;
      padding: 12px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .nav-links { display: flex; gap: 8px; flex-wrap: wrap; }
    .nav-links a { text-decoration: none; color: var(--ink-muted); font-size: 13px; padding: 5px 10px; border-radius: 6px; }
    .nav-links a:hover { background: var(--bg-canvas); color: var(--ink-strong); }
    .btn-primary {
      background: var(--accent-dark);
      color: #FFFFFF;
      border: 1px solid var(--accent-dark);
      border-radius: 6px;
      padding: 6px 14px;
      font-size: 13px;
      font-family: inherit;
      cursor: pointer;
    }
    .btn-primary:hover { background: #333333; }
    .container { max-width: 1100px; margin: 0 auto; padding: 32px 24px 64px; }
    .hero {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 32px 36px;
      margin-bottom: 28px;
    }
    .eyebrow {
      display: inline-block;
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      background: var(--warn-bg);
      color: var(--warn-ink);
      padding: 3px 10px;
      border-radius: 9999px;
      margin-bottom: 12px;
    }
    h1 {
      margin: 0 0 12px;
      font-family: var(--font-serif);
      font-size: clamp(24px, 3vw, 32px);
      line-height: 1.2;
      color: var(--ink-strong);
    }
    .hero-verdict {
      margin: 0 0 18px;
      padding-left: 14px;
      border-left: 3px solid ${failedCases.length === 0 ? 'var(--pass-ink)' : 'var(--fail-ink)'};
      max-width: 72ch;
    }
    .hero-meta {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 12px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
      font-size: 13px;
      color: var(--ink-muted);
    }
    .hero-meta strong { display: block; color: var(--ink-strong); font-size: 13.5px; }
    .section-block { margin-bottom: 36px; scroll-margin-top: 68px; }
    .section-title {
      font-family: var(--font-serif);
      font-size: 20px;
      color: var(--ink-strong);
      margin: 0 0 14px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px; margin-bottom: 18px; }
    .kpi-card, .panel-card, .defect-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 20px 22px;
    }
    .kpi-label { font-size: 12.5px; color: var(--ink-muted); font-weight: 500; }
    .kpi-number { font-family: var(--font-serif); font-size: 28px; font-weight: 700; color: var(--ink-strong); margin: 6px 0 4px; }
    .kpi-number--pass { color: var(--pass-ink); }
    .kpi-number--fail { color: var(--fail-ink); }
    .charts-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; }
    .donut-layout { display: flex; align-items: center; gap: 20px; flex-wrap: wrap; }
    .donut-wrap { position: relative; width: 132px; height: 132px; flex-shrink: 0; }
    .donut-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .donut-center strong { font-family: var(--font-serif); font-size: 22px; color: ${failedCases.length === 0 ? 'var(--pass-ink)' : 'var(--fail-ink)'}; }
    .bar-list { flex: 1; min-width: 200px; display: flex; flex-direction: column; gap: 8px; }
    .bar-item { display: grid; grid-template-columns: 92px 1fr 48px; align-items: center; gap: 8px; font-size: 12px; }
    .bar-track { height: 7px; background: var(--bg-canvas); border-radius: 4px; overflow: hidden; border: 1px solid #EBEAE6; }
    .bar-fill { height: 100%; background: var(--pass-ink); }
    .bar-fill--red { background: var(--fail-ink); }
    .bar-val { text-align: right; font-family: var(--font-mono); color: var(--ink-muted); }
    .badge {
      display: inline-flex;
      padding: 2px 9px;
      border-radius: 9999px;
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
    }
    .badge--pass { background: var(--pass-bg); color: var(--pass-ink); }
    .badge--fail { background: var(--fail-bg); color: var(--fail-ink); }
    .badge--info { background: var(--info-bg); color: var(--info-ink); }
    .defect-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; }
    .filter-bar { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
    .filter-chips { display: flex; gap: 8px; flex-wrap: wrap; }
    .btn-filter {
      border: 1px solid var(--border);
      background: var(--bg-surface);
      color: var(--ink-muted);
      border-radius: 6px;
      padding: 5px 12px;
      font-size: 12.5px;
      font-family: inherit;
      cursor: pointer;
    }
    .btn-filter[aria-pressed="true"] { background: var(--accent-dark); color: #FFFFFF; border-color: var(--accent-dark); }
    .table-wrapper {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: auto;
      max-inline-size: 100%;
      max-block-size: min(620px, 76vh);
      container-type: inline-size;
    }
    table.report-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 13.5px; text-align: left; }
    table.report-table caption { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); }
    table.report-table thead { position: sticky; inset-block-start: 0; z-index: 2; background: var(--bg-head); }
    table.report-table th, table.report-table td { padding: 12px 14px; border-bottom: 1px solid var(--border); vertical-align: top; }
    table.report-table tbody th { position: sticky; inset-inline-start: 0; z-index: 1; background: var(--bg-surface); font-family: var(--font-mono); font-size: 12px; white-space: nowrap; }
    @container (width < 640px) {
      .table-wrapper { max-block-size: none; }
      table.report-table, table.report-table thead, table.report-table tbody, table.report-table tr, table.report-table th, table.report-table td { display: block; width: 100%; }
      table.report-table thead { display: none; }
      table.report-table tbody tr { border-bottom: 2px solid var(--border-strong); padding: 6px 0; }
      table.report-table tbody th { position: sticky; inset-block-start: 0; z-index: 2; background: var(--bg-head); }
    }
    @media print {
      .topbar, .filter-bar { display: none !important; }
      .table-wrapper { max-block-size: none !important; overflow: visible !important; }
      .hero, .kpi-card, .panel-card, .defect-card { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <strong style="font-size:13.5px;">${escapeHtml(title)}</strong>
      <nav class="nav-links" aria-label="Report navigation">
        <a href="#sec-overview">${escapeHtml(t.navOverview)}</a>
        <a href="#sec-issues">${escapeHtml(t.bugTitle)}</a>
        <a href="#sec-modules">${escapeHtml(t.navModules)}</a>
      </nav>
      <button type="button" class="btn-primary" id="print-btn">${escapeHtml(t.printBtn)}</button>
    </div>
  </header>

  <main class="container">
    <section class="hero">
      <span class="eyebrow">${escapeHtml(t.eyebrowExec)}</span>
      <h1>${escapeHtml(title)}</h1>
      <p class="hero-verdict">${escapeHtml(verdictText)}</p>
      <div class="hero-meta">
        <div><span>Updated</span><strong>${escapeHtml(meta.updatedAt || '-')}</strong></div>
        <div><span>Baseline</span><strong>${escapeHtml(meta.baseline || '-')}</strong></div>
        <div><span>Static / Unit</span><strong>${escapeHtml(meta.unitSummary || '-')}</strong></div>
      </div>
    </section>

    <section class="section-block" id="sec-overview">
      <h2 class="section-title">${escapeHtml(t.navOverview)}</h2>
      <div class="kpi-grid">
        <article class="kpi-card">
          <div class="kpi-label">${escapeHtml(t.kpiPassed)}</div>
          <div class="kpi-number ${failedCases.length === 0 ? 'kpi-number--pass' : 'kpi-number--fail'} tabular">${passedCases.length} / ${totalE2e}</div>
          <span class="badge ${failedCases.length === 0 ? 'badge--pass' : 'badge--fail'}">${failedCases.length === 0 ? escapeHtml(t.allPassedBadge) : escapeHtml(t.hasIssuesBadge)}</span>
        </article>
        <article class="kpi-card">
          <div class="kpi-label">${escapeHtml(t.kpiModules)}</div>
          <div class="kpi-number tabular">${modules.length}</div>
          <span class="badge badge--info">${rounds.length} Rounds</span>
        </article>
        <article class="kpi-card">
          <div class="kpi-label">${escapeHtml(t.kpiIssues)}</div>
          <div class="kpi-number tabular">${issues.length}</div>
          <span class="badge ${failedCases.length === 0 ? 'badge--pass' : 'badge--fail'}">${failedCases.length} ${escapeHtml(t.failStatus)}</span>
        </article>
      </div>

      <div class="charts-grid">
        <article class="panel-card">
          <div class="donut-layout">
            <div class="donut-wrap">
              <svg viewBox="0 0 120 120" width="132" height="132" role="img" aria-label="Pass rate ${passPct}%">
                <circle cx="60" cy="60" r="46" fill="none" stroke="#EAEAEA" stroke-width="11" />
                <circle cx="60" cy="60" r="46" fill="none" stroke="${failedCases.length === 0 ? '#346538' : '#9F2F2D'}" stroke-width="11" stroke-dasharray="289.027" stroke-dashoffset="${dashOffset}" stroke-linecap="round" transform="rotate(-90 60 60)" />
              </svg>
              <div class="donut-center">
                <strong class="tabular">${passPct}%</strong>
                <span style="font-size:11px;color:var(--ink-muted);">${passedCases.length}/${totalE2e}</span>
              </div>
            </div>
            <div class="bar-list">${suiteBars}</div>
          </div>
        </article>
      </div>
    </section>

    <section class="section-block" id="sec-issues">
      <h2 class="section-title">${escapeHtml(t.bugTitle)}</h2>
      ${
        openDefects.length === 0
          ? `<div class="panel-card">${escapeHtml(t.bugEmpty)}</div>`
          : `<div class="defect-grid">${openDefects
              .map(
                (f) => `<article class="defect-card">
                <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:8px;">
                  <strong class="mono">${escapeHtml(f.id)}</strong>
                  <span class="badge badge--fail">${escapeHtml(t.failStatus)}</span>
                </div>
                <div style="font-weight:600;margin-bottom:6px;">${escapeHtml(f.title)}</div>
                <div style="font-size:12.5px;color:var(--ink-muted);">${escapeHtml((f.errorDetail || f.note || '').slice(0, 260))}</div>
              </article>`,
              )
              .join('')}</div>`
      }
    </section>

    <section class="section-block" id="sec-modules">
      <h2 class="section-title">${escapeHtml(t.navModules)}</h2>
      <div class="filter-bar">
        <div class="filter-chips" id="domain-filters">
          ${domainButtons
            .map(
              ([key, label], idx) =>
                `<button type="button" class="btn-filter" data-domain="${key}" aria-pressed="${idx === 0 ? 'true' : 'false'}">${escapeHtml(label)}</button>`,
            )
            .join('')}
        </div>
        <span class="mono" style="font-size:12px;color:var(--ink-muted);" id="module-filter-status"></span>
      </div>
      <div tabindex="0" role="region" aria-labelledby="cap-modules" class="table-wrapper">
        <table class="report-table">
          <caption id="cap-modules">${escapeHtml(t.navModules)}</caption>
          <thead>
            <tr>${t.modSummaryCol.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr>
          </thead>
          <tbody id="modules-tbody"></tbody>
        </table>
      </div>
    </section>
  </main>

  <script>
    const MODULES_DATA = ${safeJsonForHtml(modRowsData)};
    const STATUS_LABELS = { pass: ${JSON.stringify(t.passStatus)}, fail: ${JSON.stringify(t.failStatus)} };

    function renderModulesTable(domain) {
      const tbody = document.getElementById("modules-tbody");
      const list = domain === "ALL" ? MODULES_DATA : MODULES_DATA.filter((m) => m.domain === domain);
      tbody.replaceChildren();
      for (const m of list) {
        const tr = document.createElement("tr");
        const th = document.createElement("th"); th.scope = "row"; th.textContent = m.id;
        const t2 = document.createElement("td"); t2.textContent = m.name + " (" + m.domainLabel + ")";
        const t3 = document.createElement("td"); t3.textContent = m.summary;
        const t4 = document.createElement("td"); t4.className = "mono"; t4.textContent = m.passedText;
        const t5 = document.createElement("td");
        const b = document.createElement("span");
        b.className = m.allPassed ? "badge badge--pass" : "badge badge--fail";
        b.textContent = m.allPassed ? STATUS_LABELS.pass : STATUS_LABELS.fail;
        t5.appendChild(b);
        tr.append(th, t2, t3, t4, t5);
        tbody.appendChild(tr);
      }
      document.getElementById("module-filter-status").textContent = list.length + " / " + MODULES_DATA.length;
    }

    document.addEventListener("DOMContentLoaded", () => {
      renderModulesTable("ALL");
      document.getElementById("domain-filters").addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-domain]");
        if (!btn) return;
        for (const item of document.querySelectorAll("#domain-filters button")) {
          item.setAttribute("aria-pressed", String(item === btn));
        }
        renderModulesTable(btn.dataset.domain || "ALL");
      });
      document.getElementById("print-btn").addEventListener("click", () => window.print());
    });
  </script>
</body>
</html>
`
}
