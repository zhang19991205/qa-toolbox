import fs from 'node:fs'
import path from 'node:path'
import { loadConfig } from '../config/defaults.mjs'
import { renderBugTicketsMd } from './render-bug-tickets.mjs'
import { renderExecutiveHtml } from './render-executive-html.mjs'
import { renderLedgerHtml } from './render-ledger-html.mjs'

export async function buildAllReports(options = {}) {
  const cwd = options.cwd || process.cwd()
  const cfg = options.config || (await loadConfig(cwd))
  const lang = options.lang || cfg.lang || 'zh-CN'
  const outDir = path.resolve(cwd, options.outDir || cfg.report?.outDir || './reports')
  const ledgerPath = path.resolve(cwd, options.ledgerPath || path.join(outDir, cfg.report?.ledgerFile || 'qa-ledger.json'))

  if (!fs.existsSync(ledgerPath)) {
    throw new Error(`Ledger file not found: ${ledgerPath}. Run Playwright with "qa-toolbox/reporter" first or create a qa-ledger.json file.`)
  }

  const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'))
  fs.mkdirSync(outDir, { recursive: true })

  const ledgerHtmlPath = path.join(outDir, 'qa-ledger.html')
  const executiveHtmlPath = path.join(outDir, 'executive-report.html')
  const bugTicketsPath = path.join(outDir, 'bug-tickets.md')

  fs.writeFileSync(ledgerHtmlPath, renderLedgerHtml(ledger, lang), 'utf8')
  fs.writeFileSync(executiveHtmlPath, renderExecutiveHtml(ledger, lang), 'utf8')
  fs.writeFileSync(bugTicketsPath, renderBugTicketsMd(ledger, lang), 'utf8')

  return {
    ledgerPath,
    ledgerHtmlPath,
    executiveHtmlPath,
    bugTicketsPath,
  }
}
