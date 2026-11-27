#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../src/config/defaults.mjs'
import { auditCoverage } from '../src/recon/audit-coverage.mjs'
import { buildAllReports } from '../src/report/index.mjs'
import { sendWebhookNotification } from '../src/report/notify-webhook.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PKG_ROOT = path.resolve(__dirname, '..')

function getPkgMeta() {
  return JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'package.json'), 'utf8'))
}

function parseArgs(argv) {
  const positionals = []
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]
    if (token.startsWith('--')) {
      const eq = token.indexOf('=')
      if (eq !== -1) {
        flags[token.slice(2, eq)] = token.slice(eq + 1)
      }
      else {
        const key = token.slice(2)
        const next = argv[i + 1]
        if (next && !next.startsWith('--')) {
          flags[key] = next
          i++
        }
        else {
          flags[key] = true
        }
      }
    }
    else {
      positionals.push(token)
    }
  }
  return { command: positionals[0] || 'help', args: positionals.slice(1), flags }
}

function copyDirRecursive(srcDir, destDir, { force = false } = {}) {
  const copied = []
  const skipped = []
  fs.mkdirSync(destDir, { recursive: true })
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name)
    const destPath = path.join(destDir, entry.name)
    if (entry.isDirectory()) {
      const sub = copyDirRecursive(srcPath, destPath, { force })
      copied.push(...sub.copied)
      skipped.push(...sub.skipped)
    }
    else {
      if (fs.existsSync(destPath) && !force) {
        skipped.push(destPath)
      }
      else {
        fs.copyFileSync(srcPath, destPath)
        copied.push(destPath)
      }
    }
  }
  return { copied, skipped }
}

function printHelp() {
  const pkg = getPkgMeta()
  console.log(`qa-toolbox v${pkg.version} - Full-stack Playwright E2E QA & AI Skill Toolkit

Usage:
  qa-toolbox init [--dir ./e2e-tests] [--lang zh-CN|en-US] [--with-ci] [--force]
  qa-toolbox audit [--config qa-toolbox.config.mjs] [--json] [--out coverage-audit.json] [--strict]
  qa-toolbox report [--ledger ./reports/qa-ledger.json] [--out ./reports] [--lang zh-CN|en-US]
  qa-toolbox doctor [--config qa-toolbox.config.mjs]
  qa-toolbox install-skill [--scope global|project] [--dir <targetDir>] [--force]
  qa-toolbox notify [--ledger ./reports/qa-ledger.json] [--webhook <url>] [--provider feishu|wecom|slack|generic]
  qa-toolbox --help | --version
`)
}

async function cmdInit(flags) {
  const targetDir = path.resolve(process.cwd(), String(flags.dir || './e2e-tests'))
  const force = Boolean(flags.force)
  const lang = flags.lang === 'en-US' ? 'en-US' : 'zh-CN'
  const starterDir = path.join(PKG_ROOT, 'templates', 'starter')

  const { copied, skipped } = copyDirRecursive(starterDir, targetDir, { force })
  if (flags.lang) {
    const cfgPath = path.join(targetDir, 'qa-toolbox.config.mjs')
    if (fs.existsSync(cfgPath)) {
      const txt = fs.readFileSync(cfgPath, 'utf8').replace(/lang:\s*'[^']*'/, `lang: '${lang}'`)
      fs.writeFileSync(cfgPath, txt, 'utf8')
    }
  }

  if (flags['with-ci']) {
    const ghDest = path.join(process.cwd(), '.github', 'workflows', 'qa-toolbox.yml')
    const ghSrc = path.join(PKG_ROOT, 'templates', 'ci', 'github-actions-qa-toolbox.yml')
    if (!fs.existsSync(ghDest) || force) {
      fs.mkdirSync(path.dirname(ghDest), { recursive: true })
      fs.copyFileSync(ghSrc, ghDest)
      copied.push(ghDest)
    }
    else {
      skipped.push(ghDest)
    }
  }

  console.log(`[qa-toolbox init] Target: ${targetDir}`)
  console.log(`  Created/Updated: ${copied.length} file(s)`)
  for (const f of copied) console.log(`    + ${path.relative(process.cwd(), f) || f}`)
  if (skipped.length > 0) {
    console.log(`  Skipped existing (use --force to overwrite): ${skipped.length} file(s)`)
  }
  console.log('\nNext steps:')
  console.log(`  cd ${path.relative(process.cwd(), targetDir) || '.'}`)
  console.log('  npm init -y && npm i -D @playwright/test && npx playwright install chromium')
  console.log('  npx playwright test')
}

async function cmdAudit(flags) {
  const cfg = await loadConfig(process.cwd(), typeof flags.config === 'string' ? flags.config : '')
  const result = await auditCoverage(cfg, process.cwd())

  if (flags.out) {
    const outPath = path.resolve(process.cwd(), String(flags.out))
    fs.mkdirSync(path.dirname(outPath), { recursive: true })
    fs.writeFileSync(outPath, JSON.stringify(result, null, 2), 'utf8')
  }

  if (flags.json) {
    console.log(JSON.stringify(result, null, 2))
  }
  else {
    console.log(`[qa-toolbox audit] Summary: Pages ${result.summary.pagesCovered}/${result.summary.pagesTotal} | APIs ${result.summary.apisCovered}/${result.summary.apisTotal}`)
    for (const t of result.targets) {
      console.log(`\nTarget [${t.id}] (${t.framework}) - ${t.rootDir}`)
      console.log(`  Pages covered: ${t.pagesCovered}/${t.pagesTotal}`)
      if (t.untestedPages.length > 0) {
        console.log('  Untested pages:', t.untestedPages.slice(0, 15).join(', '))
      }
      console.log(`  APIs covered:  ${t.apisCovered}/${t.apisTotal}`)
      if (t.untestedApis.length > 0) {
        console.log('  Untested APIs:', t.untestedApis.slice(0, 15).map((a) => `${a.method} ${a.url}`).join(', '))
      }
    }
  }

  if (flags.strict) {
    const missing = (result.summary.pagesTotal - result.summary.pagesCovered) + (result.summary.apisTotal - result.summary.apisCovered)
    if (missing > 0) process.exit(1)
  }
}

async function cmdReport(flags) {
  const cfg = await loadConfig(process.cwd(), typeof flags.config === 'string' ? flags.config : '')
  const res = await buildAllReports({
    ledgerPath: typeof flags.ledger === 'string' ? flags.ledger : undefined,
    outDir: typeof flags.out === 'string' ? flags.out : undefined,
    lang: typeof flags.lang === 'string' ? flags.lang : cfg.lang,
    config: cfg,
    cwd: process.cwd(),
  })
  console.log('[qa-toolbox report] Generated artifacts:')
  console.log(`  Ledger HTML:    ${res.ledgerHtmlPath}`)
  console.log(`  Executive HTML: ${res.executiveHtmlPath}`)
  console.log(`  Bug Tickets MD: ${res.bugTicketsPath}`)
}

async function cmdDoctor(flags) {
  const cfg = await loadConfig(process.cwd(), typeof flags.config === 'string' ? flags.config : '')
  const nodeMajor = Number(process.versions.node.split('.')[0])
  console.log(`[qa-toolbox doctor] Node.js: v${process.versions.node} (${nodeMajor >= 18 ? 'OK' : 'WARN <18'})`)

  let hasPw = false
  try {
    await import('@playwright/test')
    hasPw = true
  }
  catch {
    hasPw = fs.existsSync(path.resolve(process.cwd(), 'node_modules', '@playwright', 'test'))
  }
  console.log(`[qa-toolbox doctor] @playwright/test: ${hasPw ? 'installed' : 'not found in local project (install with npm i -D @playwright/test)'}`)

  for (const t of cfg.targets || []) {
    const absRoot = path.resolve(process.cwd(), t.rootDir)
    console.log(`[qa-toolbox doctor] Target [${t.id}] rootDir (${absRoot}): ${fs.existsSync(absRoot) ? 'exists' : 'MISSING'}`)
    if (t.baseUrl) {
      try {
        const res = await fetch(t.baseUrl, { signal: AbortSignal.timeout(3000) })
        console.log(`  -> Reachability ${t.baseUrl}: HTTP ${res.status}`)
      }
      catch (err) {
        console.log(`  -> Reachability ${t.baseUrl}: unreachable (${err?.message || 'error'})`)
      }
    }
  }
}

async function cmdInstallSkill(flags) {
  const scope = flags.scope === 'project' ? 'project' : 'global'
  const destRoot = flags.dir
    ? path.resolve(process.cwd(), String(flags.dir))
    : scope === 'project'
      ? path.resolve(process.cwd(), '.agents', 'skills', 'qa-toolbox')
      : path.join(os.homedir(), '.agents', 'skills', 'qa-toolbox')

  const srcSkill = path.join(PKG_ROOT, 'skills', 'qa-toolbox')
  const { copied } = copyDirRecursive(srcSkill, destRoot, { force: true })
  console.log(`[qa-toolbox install-skill] Installed ${copied.length} file(s) to ${destRoot}`)
}

async function cmdNotify(flags) {
  const cfg = await loadConfig(process.cwd(), typeof flags.config === 'string' ? flags.config : '')
  const outDir = path.resolve(process.cwd(), cfg.report?.outDir || './reports')
  const ledgerPath = path.resolve(process.cwd(), String(flags.ledger || path.join(outDir, cfg.report?.ledgerFile || 'qa-ledger.json')))
  if (!fs.existsSync(ledgerPath)) {
    throw new Error(`Ledger file not found: ${ledgerPath}`)
  }
  const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'))
  const webhookUrl = String(flags.webhook || cfg.report?.webhookUrl || process.env.QA_TOOLBOX_WEBHOOK_URL || '')
  const provider = String(flags.provider || cfg.report?.webhookProvider || 'feishu')
  const res = await sendWebhookNotification({ webhookUrl, provider, ledger, lang: cfg.lang })
  console.log(`[qa-toolbox notify] Sent to ${provider}: HTTP ${res.status} (${res.ok ? 'OK' : 'FAILED'})`)
  if (!res.ok) process.exit(1)
}

async function main() {
  const { command, flags } = parseArgs(process.argv.slice(2))
  if (flags.version || command === '-v') {
    console.log(getPkgMeta().version)
    return
  }
  if (flags.help || command === 'help' || command === '-h') {
    printHelp()
    return
  }

  if (command === 'init') await cmdInit(flags)
  else if (command === 'audit') await cmdAudit(flags)
  else if (command === 'report') await cmdReport(flags)
  else if (command === 'doctor') await cmdDoctor(flags)
  else if (command === 'install-skill') await cmdInstallSkill(flags)
  else if (command === 'notify') await cmdNotify(flags)
  else {
    console.error(`Unknown command: ${command}`)
    printHelp()
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('[qa-toolbox] Error:', err?.message || err)
  process.exit(1)
})
