import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const DEFAULT_CONFIG = {
  lang: 'zh-CN',
  mode: 'fullstack',
  testDir: './tests',
  targets: [
    {
      id: 'web',
      name: 'Main Web App',
      framework: 'auto',
      rootDir: '../src',
      baseUrl: 'http://localhost:3000',
      apiBaseUrl: 'http://localhost:8080/api',
    },
  ],
  networkSentinel: {
    enabled: true,
    successCodes: [0, 200],
    codeField: 'code',
    messageField: 'msg',
    slowApiMs: 3000,
    ignoreUrlPatterns: ['/favicon\\.ico', '\\.(?:png|jpe?g|gif|webp|svg|woff2?|css|js|map)(?:\\?|$)'],
    ignoreStatuses: [],
    failOnSlow: false,
  },
  domAudit: {
    dirtyTextRegex: '\\bNaN\\b|\\bundefined\\b|\\[object Object\\]|Invalid Date|¥\\s*null|¥\\s*NaN|\\$\\s*NaN',
    fallbackImagePatterns: [],
    viewports: [1440, 480],
    maxOverflowPx: 2,
  },
  report: {
    outDir: './reports',
    ledgerFile: 'qa-ledger.json',
    autoReport: true,
    projectName: 'Full-Stack Web Platform',
    endpointsSummary: 'Configure endpointsSummary in qa-toolbox.config.mjs',
    unitTestSummary: 'Not configured',
    webhookProvider: 'feishu',
    webhookUrl: '',
  },
}

function mergeDeep(base, override) {
  if (!override || typeof override !== 'object') {
    return structuredClone(base)
  }
  const out = Array.isArray(base) ? [...base] : { ...base }
  for (const [k, v] of Object.entries(override)) {
    if (v === undefined) continue
    if (Array.isArray(v)) {
      out[k] = [...v]
    }
    else if (v && typeof v === 'object' && base && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      out[k] = mergeDeep(base[k], v)
    }
    else {
      out[k] = v
    }
  }
  return out
}

/**
 * Load qa-toolbox.config.mjs or qa-toolbox.config.json from cwd or parent.
 */
export async function loadConfig(cwd = process.cwd(), explicitPath = '') {
  const candidates = explicitPath
    ? [path.resolve(cwd, explicitPath)]
    : [
        path.resolve(cwd, 'qa-toolbox.config.mjs'),
        path.resolve(cwd, 'qa-toolbox.config.js'),
        path.resolve(cwd, 'qa-toolbox.config.json'),
      ]

  let loaded = null
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue
    if (candidate.endsWith('.json')) {
      loaded = JSON.parse(fs.readFileSync(candidate, 'utf8'))
      break
    }
    const mod = await import(pathToFileURL(candidate).href + '?t=' + Date.now())
    loaded = mod.default || mod.config || mod
    break
  }

  return mergeDeep(DEFAULT_CONFIG, loaded || {})
}
