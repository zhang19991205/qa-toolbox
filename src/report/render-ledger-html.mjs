import { getMessages } from './i18n.mjs'

function safeJsonForHtml(obj) {
  return JSON.stringify(obj, null, 2).replace(/</g, '\\u003c')
}

export function renderLedgerHtml(ledger, lang = 'zh-CN') {
  const t = getMessages(lang)
  const title = `${ledger.meta?.project || 'Project'} · ${t.ledgerTitleSuffix}`

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeAttr(title)}</title>
  <style>
    :root {
      --bg-canvas: #F7F6F3;
      --bg-surface: #FFFFFF;
      --bg-subtle: #FBFBFA;
      --bg-row-head: #F4F3EF;
      --border: #EAEAEA;
      --border-strong: #D6D5D0;
      --ink: #2F3437;
      --ink-strong: #1F2326;
      --ink-muted: #6E6D69;
      --pass-bg: #EDF3EC;
      --pass-ink: #346538;
      --fail-bg: #FDEBEC;
      --fail-ink: #9F2F2D;
      --warn-bg: #FBF3DB;
      --warn-ink: #956400;
      --info-bg: #E1F3FE;
      --info-ink: #1F6C9F;
      --neutral-bg: #EFEFED;
      --neutral-ink: #55544F;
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
      font-size: 14.5px;
      line-height: 1.6;
    }
    .topbar {
      background: var(--bg-surface);
      border-bottom: 1px solid var(--border);
      position: sticky;
      top: 0;
      z-index: 20;
    }
    .topbar-inner {
      max-width: 1180px;
      margin: 0 auto;
      padding: 12px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .nav-list {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .nav-list a {
      text-decoration: none;
      color: var(--ink-muted);
      font-size: 13px;
      padding: 5px 10px;
      border-radius: 6px;
    }
    .nav-list a:hover { background: var(--bg-canvas); color: var(--ink-strong); }
    .container { max-width: 1180px; margin: 0 auto; padding: 28px 20px 64px; }
    .hero {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 28px 32px;
      margin-bottom: 24px;
    }
    .eyebrow {
      display: inline-block;
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      padding: 3px 10px;
      border-radius: 9999px;
      background: var(--warn-bg);
      color: var(--warn-ink);
      margin-bottom: 10px;
    }
    h1 {
      margin: 0 0 8px;
      font-family: var(--font-serif);
      font-size: clamp(22px, 2.8vw, 30px);
      color: var(--ink-strong);
      line-height: 1.2;
    }
    .subtitle { margin: 0 0 14px; color: var(--ink-muted); font-size: 13.5px; }
    .meta-pills { display: flex; flex-wrap: wrap; gap: 8px; }
    .meta-pill {
      font-size: 12px;
      background: var(--bg-subtle);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 4px 10px;
      color: var(--ink-muted);
    }
    .meta-pill strong { color: var(--ink-strong); }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 14px;
      margin-bottom: 28px;
    }
    .kpi-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 18px 20px;
    }
    .kpi-label { font-size: 12.5px; color: var(--ink-muted); font-weight: 500; }
    .kpi-value {
      font-family: var(--font-serif);
      font-size: 28px;
      font-weight: 700;
      color: var(--ink-strong);
      margin: 4px 0;
      font-variant-numeric: tabular-nums;
    }
    .kpi-value--success { color: var(--pass-ink); }
    .kpi-value--fail { color: var(--fail-ink); }
    .kpi-sub { font-size: 12px; color: var(--ink-muted); }
    .section-block { margin-bottom: 34px; scroll-margin-top: 68px; }
    .section-title {
      font-family: var(--font-serif);
      font-size: 20px;
      color: var(--ink-strong);
      margin: 0 0 12px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border);
    }
    .filter-panel {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 16px 18px;
      margin-bottom: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .search-input {
      width: 100%;
      padding: 8px 12px;
      border: 1px solid var(--border-strong);
      border-radius: 6px;
      font-size: 13.5px;
      font-family: inherit;
      color: var(--ink-strong);
      background: var(--bg-surface);
    }
    .filter-chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .btn-filter, .btn-secondary {
      border: 1px solid var(--border);
      background: var(--bg-surface);
      color: var(--ink);
      border-radius: 6px;
      padding: 5px 11px;
      font-size: 12.5px;
      font-family: inherit;
      cursor: pointer;
    }
    .btn-filter[aria-pressed="true"] { background: #111111; color: #FFFFFF; border-color: #111111; }
    .accordion-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .filter-status { font-size: 12.5px; color: var(--ink-muted); }
    [command="--toggle-all"][aria-expanded="true"] .expand,
    [command="--toggle-all"][aria-expanded="false"] .collapse { display: none; }
    .module-card {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      margin-bottom: 12px;
    }
    .module-card summary {
      list-style: none;
      padding: 14px 18px;
      cursor: pointer;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      font-weight: 600;
      color: var(--ink-strong);
    }
    .module-card summary::-webkit-details-marker { display: none; }
    .summary-left { display: inline-flex; align-items: center; gap: 8px; }
    .summary-left::before {
      content: "";
      inline-size: 13px;
      block-size: 13px;
      flex-shrink: 0;
      background-color: var(--ink-muted);
      -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath fill='black' d='M3.2 5.5a.75.75 0 0 1 1.06 0L8 9.24l3.74-3.74a.75.75 0 1 1 1.06 1.06l-4.27 4.27a.75.75 0 0 1-1.06 0L3.2 6.56a.75.75 0 0 1 0-1.06Z'/%3E%3C/svg%3E") no-repeat center / contain;
      mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath fill='black' d='M3.2 5.5a.75.75 0 0 1 1.06 0L8 9.24l3.74-3.74a.75.75 0 1 1 1.06 1.06l-4.27 4.27a.75.75 0 0 1-1.06 0L3.2 6.56a.75.75 0 0 1 0-1.06Z'/%3E%3C/svg%3E") no-repeat center / contain;
      rotate: -90deg;
    }
    details[open] > summary .summary-left::before { rotate: 0deg; }
    details::details-content { interpolate-size: allow-keywords; overflow: clip; contain: layout; }
    details:not([open])::details-content { block-size: 0; }
    @media (prefers-reduced-motion: no-preference) {
      .summary-left::before { transition: rotate 0.2s ease; }
      details::details-content {
        transition: block-size, content-visibility, display;
        transition-duration: 0.25s;
        transition-timing-function: ease-in-out;
        transition-behavior: allow-discrete;
      }
    }
    .module-content { padding: 0 18px 18px; border-top: 1px solid var(--border); }
    .module-scope { margin: 12px 0; font-size: 13px; color: var(--ink-muted); }
    .badge {
      display: inline-flex;
      align-items: center;
      padding: 2px 9px;
      border-radius: 9999px;
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
    }
    .badge--pass { background: var(--pass-bg); color: var(--pass-ink); }
    .badge--fail { background: var(--fail-bg); color: var(--fail-ink); }
    .badge--warn { background: var(--warn-bg); color: var(--warn-ink); }
    .badge--info { background: var(--info-bg); color: var(--info-ink); }
    .badge--neutral { background: var(--neutral-bg); color: var(--neutral-ink); }
    .table-wrapper {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: auto;
      max-inline-size: 100%;
      max-block-size: min(560px, 76vh);
      container-type: inline-size;
    }
    table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 13px; text-align: left; }
    caption { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0); }
    thead { position: sticky; inset-block-start: 0; z-index: 2; background: var(--bg-row-head); }
    th, td { padding: 10px 12px; border-bottom: 1px solid var(--border); vertical-align: top; }
    thead th { color: var(--ink-muted); font-size: 12px; font-weight: 600; border-bottom: 1px solid var(--border-strong); }
    tbody th { position: sticky; inset-inline-start: 0; z-index: 1; background: var(--bg-surface); font-family: var(--font-mono); font-size: 12px; white-space: nowrap; }
    .step-list { margin: 4px 0 0; padding-left: 18px; color: var(--ink-muted); font-size: 12.5px; }
    .mono { font-family: var(--font-mono); font-size: 12px; word-break: break-all; }
    @container (width < 640px) {
      .table-wrapper { max-block-size: none; }
      table, thead, tbody, tr, th, td { display: block; width: 100%; }
      thead { display: none; }
      tr { border-bottom: 2px solid var(--border-strong); padding: 8px 0; }
      tbody th { position: sticky; inset-block-start: 0; z-index: 2; background: var(--bg-row-head); }
    }
    @media print {
      .topbar, .filter-panel { display: none !important; }
      .table-wrapper { max-block-size: none !important; overflow: visible !important; }
      details:not([open])::details-content { block-size: auto !important; content-visibility: visible !important; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <strong style="font-size:13px;">${escapeAttr(title)}</strong>
      <ul class="nav-list">
        <li><a href="#sec-overview">${escapeAttr(t.navOverview)}</a></li>
        <li><a href="#sec-modules">${escapeAttr(t.navModules)}</a></li>
        <li><a href="#sec-issues">${escapeAttr(t.navIssues)}</a></li>
        <li><a href="#sec-rounds">${escapeAttr(t.navRounds)}</a></li>
      </ul>
    </div>
  </header>

  <main class="container">
    <section class="hero">
      <span class="eyebrow">${escapeAttr(t.eyebrowLedger)}</span>
      <h1>${escapeAttr(title)}</h1>
      <p class="subtitle" id="header-subtitle"></p>
      <div class="meta-pills" id="meta-pills"></div>
    </section>

    <section class="section-block" id="sec-overview">
      <h2 class="section-title">${escapeAttr(t.navOverview)}</h2>
      <div class="kpi-grid" id="kpi-grid"></div>
    </section>

    <section class="section-block" id="sec-modules">
      <h2 class="section-title">${escapeAttr(t.navModules)}</h2>
      <div class="filter-panel">
        <input type="search" id="ledger-search" class="search-input" placeholder="${escapeAttr(t.searchPlaceholder)}" />
        <div class="filter-chips" id="suite-filter-group"></div>
        <div class="accordion-toolbar">
          <span class="filter-status" id="filter-status"></span>
          <button type="button" class="btn-secondary" id="toggle-all-btn" commandfor="module-accordion" command="--toggle-all" aria-expanded="true">
            <span class="expand">${escapeAttr(t.expandAll)}</span>
            <span class="collapse">${escapeAttr(t.collapseAll)}</span>
          </button>
        </div>
      </div>
      <section class="accordion" id="module-accordion" aria-label="Modules"></section>
    </section>

    <section class="section-block" id="sec-issues">
      <h2 class="section-title">${escapeAttr(t.navIssues)}</h2>
      <div tabindex="0" role="region" aria-labelledby="cap-issues" class="table-wrapper">
        <table>
          <caption id="cap-issues">${escapeAttr(t.navIssues)}</caption>
          <thead>
            <tr>${t.issueCol.map((c) => `<th>${escapeAttr(c)}</th>`).join('')}</tr>
          </thead>
          <tbody id="issues-tbody"></tbody>
        </table>
      </div>
    </section>

    <section class="section-block" id="sec-rounds">
      <h2 class="section-title">${escapeAttr(t.navRounds)}</h2>
      <div tabindex="0" role="region" aria-labelledby="cap-rounds" class="table-wrapper">
        <table>
          <caption id="cap-rounds">${escapeAttr(t.navRounds)}</caption>
          <thead>
            <tr>${t.roundCol.map((c) => `<th>${escapeAttr(c)}</th>`).join('')}</tr>
          </thead>
          <tbody id="rounds-tbody"></tbody>
        </table>
      </div>
    </section>
  </main>

  <script>
    const LEDGER_DATA = ${safeJsonForHtml(ledger)};
    const LANG = ${JSON.stringify(lang)};
    const LABELS = ${safeJsonForHtml(t)};
    const filterState = { suite: "ALL", query: "" };

    function renderAll() {
      const meta = LEDGER_DATA.meta || {};
      const modules = LEDGER_DATA.modules || [];
      const issues = LEDGER_DATA.issues || [];
      const rounds = LEDGER_DATA.rounds || [];

      document.getElementById("header-subtitle").textContent =
        [meta.project, meta.updatedAt, meta.baseline].filter(Boolean).join(" | ");

      const pills = document.getElementById("meta-pills");
      pills.replaceChildren();
      for (const [k, v] of [["Browser", meta.browser], ["Endpoints", meta.endpoints], ["Static/Unit", meta.unitSummary]]) {
        if (!v) continue;
        const d = document.createElement("div");
        d.className = "meta-pill";
        const s = document.createElement("strong");
        s.textContent = k + ": ";
        const t = document.createElement("span");
        t.textContent = v;
        d.append(s, t);
        pills.appendChild(d);
      }

      const allCases = modules.flatMap((m) => m.cases || []);
      const passedCount = allCases.filter((c) => c.status === "pass").length;
      const failedCount = allCases.filter((c) => c.status === "fail").length;

      const kpiGrid = document.getElementById("kpi-grid");
      kpiGrid.replaceChildren();
      const kpis = [
        { label: LABELS.kpiPassed, val: passedCount + " / " + allCases.length, cls: failedCount === 0 ? "kpi-value kpi-value--success" : "kpi-value kpi-value--fail", sub: failedCount === 0 ? LABELS.allPassedBadge : failedCount + " " + LABELS.failStatus },
        { label: LABELS.kpiModules, val: String(modules.length), cls: "kpi-value", sub: "Playwright + Runtime Sentinel" },
        { label: LABELS.kpiIssues, val: String(issues.length), cls: "kpi-value", sub: issues.length === 0 ? LABELS.zeroOpenBadge : issues.filter((i) => i.open !== false).length + " open" },
        { label: LABELS.kpiRounds, val: String(rounds.length), cls: "kpi-value", sub: meta.updatedAt || "" },
      ];
      for (const k of kpis) {
        const card = document.createElement("article");
        card.className = "kpi-card";
        const l = document.createElement("div"); l.className = "kpi-label"; l.textContent = k.label;
        const v = document.createElement("div"); v.className = k.cls; v.textContent = k.val;
        const s = document.createElement("div"); s.className = "kpi-sub"; s.textContent = k.sub;
        card.append(l, v, s);
        kpiGrid.appendChild(card);
      }

      const suites = ["ALL", ...new Set(allCases.map((c) => c.suite || "default"))];
      const chipWrap = document.getElementById("suite-filter-group");
      chipWrap.replaceChildren();
      for (const s of suites) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "btn-filter";
        b.dataset.suite = s;
        b.setAttribute("aria-pressed", String(filterState.suite === s));
        b.textContent = s === "ALL" ? LABELS.allFilter : s;
        chipWrap.appendChild(b);
      }

      renderModules();

      const iBody = document.getElementById("issues-tbody");
      iBody.replaceChildren();
      if (issues.length === 0) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 5;
        td.textContent = LABELS.bugEmpty;
        tr.appendChild(td);
        iBody.appendChild(tr);
      } else {
        for (const iss of issues) {
          const tr = document.createElement("tr");
          const th = document.createElement("th"); th.scope = "row"; th.textContent = iss.id || "-";
          const c2 = document.createElement("td"); c2.textContent = [iss.category, iss.round].filter(Boolean).join(" | ");
          const c3 = document.createElement("td"); c3.textContent = iss.symptom || "";
          const c4 = document.createElement("td"); c4.textContent = iss.resolution || "";
          const c5 = document.createElement("td"); c5.className = "mono"; c5.textContent = (iss.caseRefs || []).join(", ");
          tr.append(th, c2, c3, c4, c5);
          iBody.appendChild(tr);
        }
      }

      const rBody = document.getElementById("rounds-tbody");
      rBody.replaceChildren();
      for (const r of [...rounds].reverse()) {
        const tr = document.createElement("tr");
        const th = document.createElement("th"); th.scope = "row"; th.textContent = r.id;
        const d = document.createElement("td"); d.className = "mono"; d.textContent = r.date || "";
        const sc = document.createElement("td"); sc.textContent = r.scope || "";
        const rs = document.createElement("td"); rs.textContent = r.result || "";
        const sm = document.createElement("td"); sm.textContent = r.summary || "";
        tr.append(th, d, sc, rs, sm);
        rBody.appendChild(tr);
      }
    }

    function renderModules() {
      const accordion = document.getElementById("module-accordion");
      accordion.replaceChildren();
      const q = filterState.query.trim().toLowerCase();
      let shown = 0;

      for (const mod of LEDGER_DATA.modules || []) {
        const cases = (mod.cases || []).filter((c) => {
          if (filterState.suite !== "ALL" && c.suite !== filterState.suite) return false;
          if (!q) return true;
          return [mod.id, mod.name, c.id, c.title, c.note, c.specPath, ...(c.steps || [])].join(" ").toLowerCase().includes(q);
        });
        if (cases.length === 0) continue;
        shown += cases.length;

        const det = document.createElement("details");
        det.className = "module-card";
        det.open = true;

        const sum = document.createElement("summary");
        const left = document.createElement("span");
        left.className = "summary-left";
        left.textContent = mod.id + " · " + mod.name;
        const passCnt = cases.filter((c) => c.status === "pass").length;
        const badge = document.createElement("span");
        badge.className = passCnt === cases.length ? "badge badge--pass" : "badge badge--fail";
        badge.textContent = passCnt + " / " + cases.length;
        sum.append(left, badge);

        const body = document.createElement("div");
        body.className = "module-content";
        if (mod.scope) {
          const p = document.createElement("p");
          p.className = "module-scope";
          p.textContent = mod.scope;
          body.appendChild(p);
        }

        const wrap = document.createElement("div");
        wrap.className = "table-wrapper";
        wrap.tabIndex = 0;
        const tbl = document.createElement("table");
        tbl.innerHTML = "<thead><tr><th>Case ID</th><th>Suite</th><th>Title & Steps</th><th>Status</th><th>Note</th><th>Spec</th></tr></thead>";
        const tb = document.createElement("tbody");
        for (const c of cases) {
          const tr = document.createElement("tr");
          const th = document.createElement("th"); th.scope = "row"; th.textContent = c.id;
          const ts = document.createElement("td"); ts.textContent = c.suiteLabel || c.suite || "-";
          const tt = document.createElement("td");
          const strong = document.createElement("strong"); strong.textContent = c.title;
          tt.appendChild(strong);
          if (Array.isArray(c.steps) && c.steps.length > 0) {
            const ol = document.createElement("ol");
            ol.className = "step-list";
            for (const st of c.steps) {
              const li = document.createElement("li");
              li.textContent = st;
              ol.appendChild(li);
            }
            tt.appendChild(ol);
          }
          const stTd = document.createElement("td");
          const b = document.createElement("span");
          b.className = c.status === "pass" ? "badge badge--pass" : c.status === "fail" ? "badge badge--fail" : "badge badge--neutral";
          const lbl = LANG === "en-US" ? (c.statusLabelEn || c.status) : (c.statusLabel || c.status);
          b.textContent = lbl + (c.duration ? " (" + c.duration + ")" : "");
          stTd.appendChild(b);

          const nt = document.createElement("td"); nt.textContent = c.note || c.errorDetail || "-";
          const sp = document.createElement("td"); sp.className = "mono"; sp.textContent = c.specPath || "-";
          tr.append(th, ts, tt, stTd, nt, sp);
          tb.appendChild(tr);
        }
        tbl.appendChild(tb);
        wrap.appendChild(tbl);
        body.appendChild(wrap);
        det.append(sum, body);
        accordion.appendChild(det);
      }

      document.getElementById("filter-status").textContent = shown === 0 ? LABELS.noMatchingCases : String(shown) + " cases";
      syncToggleBtn();
    }

    function syncToggleBtn() {
      const acc = document.getElementById("module-accordion");
      const btn = document.getElementById("toggle-all-btn");
      if (!acc || !btn) return;
      const items = acc.querySelectorAll(":scope > details");
      const allOpen = items.length > 0 && Array.prototype.every.call(items, (d) => d.open);
      btn.setAttribute("aria-expanded", String(allOpen));
    }

    document.addEventListener("DOMContentLoaded", () => {
      renderAll();
      document.getElementById("ledger-search").addEventListener("input", (e) => {
        filterState.query = e.target.value || "";
        renderModules();
      });
      document.getElementById("suite-filter-group").addEventListener("click", (e) => {
        const b = e.target.closest("button[data-suite]");
        if (!b) return;
        filterState.suite = b.dataset.suite || "ALL";
        for (const item of document.querySelectorAll("#suite-filter-group button")) {
          item.setAttribute("aria-pressed", String(item === b));
        }
        renderModules();
      });
    });

    document.addEventListener("command", (e) => {
      if (e.command !== "--toggle-all") return;
      const expand = e.source && e.source.getAttribute("aria-expanded") !== "true";
      for (const d of e.target.querySelectorAll(":scope > details")) d.open = expand;
      syncToggleBtn();
    }, { capture: true });

    if (!Object.hasOwn(HTMLButtonElement.prototype, "commandForElement")) {
      document.addEventListener("click", (e) => {
        const btn = e.target instanceof Element ? e.target.closest('[command="--toggle-all"]') : null;
        if (!btn) return;
        const acc = document.getElementById("module-accordion");
        const expand = btn.getAttribute("aria-expanded") !== "true";
        for (const d of acc.querySelectorAll(":scope > details")) d.open = expand;
        syncToggleBtn();
      });
    }

    document.addEventListener("toggle", (e) => {
      if (e.target instanceof HTMLDetailsElement && e.target.matches("#module-accordion > details")) {
        syncToggleBtn();
      }
    }, { capture: true });
  </script>
</body>
</html>
`
}

function escapeAttr(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
