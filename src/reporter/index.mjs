import fs from 'node:fs'
import path from 'node:path'
import { loadConfig } from '../config/defaults.mjs'
import { buildAllReports } from '../report/index.mjs'
import { sendWebhookNotification } from '../report/notify-webhook.mjs'
import { extractQaMeta } from '../runtime/qa-meta.mjs'

function formatDuration(ms) {
  if (!ms || ms < 1000) return `${Math.max(0, Math.round(ms || 0))}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

function stripAnsi(str) {
  return String(str || '').replace(/\x1b\[[0-9;]*m/g, '')
}

function mapTestStatus(status) {
  if (status === 'passed') return { status: 'pass', statusLabelZh: '已通过', statusLabelEn: 'Passed' }
  if (status === 'skipped') return { status: 'pending', statusLabelZh: '已跳过', statusLabelEn: 'Skipped' }
  return { status: 'fail', statusLabelZh: '失败待修', statusLabelEn: 'Failed' }
}

function readExistingLedger(ledgerPath) {
  if (!fs.existsSync(ledgerPath)) return null
  try {
    return JSON.parse(fs.readFileSync(ledgerPath, 'utf8'))
  }
  catch {
    return null
  }
}

function deriveModuleAndCase(test, result, rootDir) {
  const qa = extractQaMeta(test.annotations) || {}
  const titleParts = typeof test.titlePath === 'function' ? test.titlePath() : [test.title]
  const projectName = (qa.suite || titleParts[1] || 'default').trim()
  const describeName = titleParts.length >= 3 ? titleParts[2] : 'Default Module'
  const relFile = test.location?.file ? path.relative(rootDir, test.location.file).replace(/\\/g, '/') : ''
  const line = test.location?.line ? `:${test.location.line}` : ''
  const specPath = `${relFile}${line}`
  const fallbackId = `${projectName.toUpperCase().replace(/[^A-Z0-9]+/g, '')}-${String(test.title || '').slice(0, 12)}`
  const caseId = qa.id || specPath || fallbackId
  const moduleId = qa.moduleId || `MOD-${projectName.toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'CORE'}`
  const moduleName = qa.moduleName || describeName
  const moduleScope = qa.moduleScope || ''
  const domain = qa.domain || 'trade'

  const statusMeta = mapTestStatus(result.status)
  const firstError = Array.isArray(result.errors) && result.errors.length > 0 ? result.errors[0] : null
  const errMsg = firstError ? stripAnsi(firstError.message || firstError.stack || String(firstError)).trim() : ''

  return {
    moduleId,
    moduleName,
    moduleScope,
    domain,
    caseObj: {
      id: caseId,
      suite: projectName,
      suiteLabel: qa.suiteLabel || projectName,
      title: test.title,
      steps: Array.isArray(qa.steps) && qa.steps.length > 0 ? qa.steps : [test.title],
      status: statusMeta.status,
      statusLabel: statusMeta.statusLabelZh,
      statusLabelEn: statusMeta.statusLabelEn,
      duration: formatDuration(result.duration),
      issueRefs: Array.isArray(qa.issueRefs) ? qa.issueRefs : [],
      note: qa.note || (errMsg ? errMsg.split('\n')[0].slice(0, 260) : ''),
      errorDetail: errMsg,
      specPath,
    },
  }
}

export function mergeLedgerRun(existingLedger, runRecords, config, summaryMeta = {}) {
  const base = existingLedger && typeof existingLedger === 'object' ? structuredClone(existingLedger) : {}
  const modulesMap = new Map()
  if (Array.isArray(base.modules)) {
    for (const m of base.modules) {
      modulesMap.set(m.id, { ...m, cases: Array.isArray(m.cases) ? [...m.cases] : [] })
    }
  }

  let runPassed = 0
  let runFailed = 0
  let runSkipped = 0

  for (const rec of runRecords) {
    const cleanCase = {
      ...rec.caseObj,
      errorDetail: stripAnsi(rec.caseObj.errorDetail || ''),
      note: stripAnsi(rec.caseObj.note || ''),
    }
    if (cleanCase.status === 'pass') runPassed++
    else if (cleanCase.status === 'fail') runFailed++
    else runSkipped++

    let mod = modulesMap.get(rec.moduleId)
    if (!mod) {
      mod = {
        id: rec.moduleId,
        name: rec.moduleName,
        scope: rec.moduleScope || rec.moduleName,
        domain: rec.domain || 'trade',
        cases: [],
      }
      modulesMap.set(rec.moduleId, mod)
    }
    if (rec.moduleName && (!mod.name || mod.name === 'Default Module')) mod.name = rec.moduleName
    if (rec.moduleScope) mod.scope = rec.moduleScope
    if (rec.domain) mod.domain = rec.domain

    const idx = mod.cases.findIndex((c) => c.id === cleanCase.id || (c.specPath && c.specPath === cleanCase.specPath))
    if (idx >= 0) {
      mod.cases[idx] = { ...mod.cases[idx], ...cleanCase }
    }
    else {
      mod.cases.push(cleanCase)
    }
  }

  const modules = [...modulesMap.values()]
  const rounds = Array.isArray(base.rounds) ? [...base.rounds] : []
  const roundNum = rounds.length + 1
  const allCases = modules.flatMap((m) => m.cases || [])
  const e2eCases = allCases.filter((c) => c.suite !== 'unit')
  const totalPassed = e2eCases.filter((c) => c.status === 'pass').length
  const totalFailed = e2eCases.filter((c) => c.status === 'fail').length

  rounds.push({
    id: `Round ${roundNum}`,
    date: new Date().toISOString().slice(0, 16).replace('T', ' '),
    scope: summaryMeta.scope || `Playwright run (${runRecords.length} tests)`,
    result: `${runPassed}/${runRecords.length} passed${runFailed > 0 ? `, ${runFailed} failed` : ''} (${formatDuration(summaryMeta.durationMs || 0)})`,
    summary: `Executed ${runRecords.length} tests: ${runPassed} passed, ${runFailed} failed, ${runSkipped} skipped. Cumulative baseline: ${totalPassed}/${e2eCases.length}.`,
  })

  const issues = Array.isArray(base.issues) ? [...base.issues] : []
  const roadmap = Array.isArray(base.roadmap) ? [...base.roadmap] : []

  const lang = config.lang || 'zh-CN'
  const baselineText =
    lang === 'en-US'
      ? `Round ${roundNum} · Cumulative E2E ${totalPassed}/${e2eCases.length} passed${totalFailed > 0 ? ` (${totalFailed} failed)` : ''}`
      : `Round ${roundNum} · 累计 E2E ${totalPassed}/${e2eCases.length} 通过${totalFailed > 0 ? `（${totalFailed} 项待修复）` : '全部通过'}`

  return {
    meta: {
      project: config.report?.projectName || base.meta?.project || 'Full-Stack Web Platform',
      updatedAt: new Date().toISOString().slice(0, 10),
      baseline: baselineText,
      browser: base.meta?.browser || 'Playwright Chromium / Microsoft Edge',
      endpoints: config.report?.endpointsSummary || base.meta?.endpoints || '',
      unitSummary: config.report?.unitTestSummary || base.meta?.unitSummary || '',
      lang,
      targets: config.targets || [],
    },
    rounds,
    modules,
    issues,
    roadmap,
  }
}

export default class QaToolboxReporter {
  constructor(options = {}) {
    this.options = options
    this.cwd = options.cwd || process.cwd()
    this.rootDir = this.cwd
    this.records = []
    this.startTime = Date.now()
  }

  onBegin(config, _suite) {
    this.startTime = Date.now()
    if (config?.rootDir) {
      this.rootDir = config.rootDir
    }
  }

  onTestEnd(test, result) {
    this.records.push(deriveModuleAndCase(test, result, this.rootDir))
  }

  async onEnd(result) {
    const cfg = await loadConfig(this.cwd, this.options.configPath || '')
    const mergedCfg = {
      ...cfg,
      ...this.options,
      report: { ...cfg.report, ...(this.options.report || {}) },
    }
    const outDir = path.resolve(this.cwd, mergedCfg.report?.outDir || './reports')
    fs.mkdirSync(outDir, { recursive: true })
    const ledgerPath = path.join(outDir, mergedCfg.report?.ledgerFile || 'qa-ledger.json')

    const existing = readExistingLedger(ledgerPath)
    const ledger = mergeLedgerRun(existing, this.records, mergedCfg, {
      durationMs: Date.now() - this.startTime,
      status: result?.status,
    })
    fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2), 'utf8')

    if (mergedCfg.report?.autoReport !== false) {
      await buildAllReports({
        ledgerPath,
        outDir,
        lang: mergedCfg.lang,
        config: mergedCfg,
        cwd: this.cwd,
      })
    }

    if (mergedCfg.report?.webhookUrl) {
      await sendWebhookNotification({
        webhookUrl: mergedCfg.report.webhookUrl,
        provider: mergedCfg.report.webhookProvider || 'feishu',
        ledger,
        lang: mergedCfg.lang,
      }).catch((err) => {
        console.warn('[qa-toolbox] Webhook notification failed:', err?.message || err)
      })
    }
  }
}
