import fs from 'node:fs'
import path from 'node:path'

function walkFiles(dir, exts) {
  if (!dir || !fs.existsSync(dir)) return []
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts))
    }
    else if (!exts || exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full)
    }
  }
  return out
}

function globToRegex(globStr) {
  const normalized = String(globStr || '').replace(/\\/g, '/')
  const escaped = normalized
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '(?:.+/)?')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '.')
  return new RegExp(`^${escaped}$`)
}

function detectFramework(targetRoot, declaredFramework) {
  if (declaredFramework && declaredFramework !== 'auto') {
    return declaredFramework
  }
  if (fs.existsSync(path.join(targetRoot, 'pages.json')) || fs.existsSync(path.join(targetRoot, 'pages.config.ts'))) {
    return 'uniapp'
  }
  const parentRoot = path.dirname(targetRoot)
  if (
    fs.existsSync(path.join(parentRoot, 'next.config.js'))
    || fs.existsSync(path.join(parentRoot, 'next.config.mjs'))
    || fs.existsSync(path.join(parentRoot, 'next.config.ts'))
    || fs.existsSync(path.join(targetRoot, 'app'))
  ) {
    if (fs.existsSync(path.join(targetRoot, 'app'))) return 'nextjs'
  }
  const hasVue = walkFiles(targetRoot, ['.vue']).length > 0
  if (hasVue) return 'vue3'
  const hasReact = walkFiles(targetRoot, ['.tsx', '.jsx']).length > 0
  if (hasReact) return 'react'
  return 'vite'
}

function discoverPages(target, framework, targetRoot) {
  const routes = new Set()

  if (target.pageGlob) {
    const re = globToRegex(target.pageGlob)
    for (const f of walkFiles(targetRoot, ['.vue', '.tsx', '.jsx', '.ts', '.js', '.html'])) {
      const rel = path.relative(targetRoot, f).replace(/\\/g, '/')
      if (re.test(rel)) {
        routes.add('/' + rel.replace(/\.(vue|tsx|jsx|ts|js|html)$/, '').replace(/\/index$/, ''))
      }
    }
    return [...routes].sort()
  }

  if (framework === 'uniapp') {
    const pagesDir = path.resolve(targetRoot, target.pagesDir || 'pages')
    for (const f of walkFiles(pagesDir, ['.vue'])) {
      const rel = path.relative(pagesDir, f).replace(/\\/g, '/').replace(/\.vue$/, '')
      routes.add(`/pages/${rel}`)
    }
    return [...routes].sort()
  }

  if (framework === 'nextjs') {
    const appDir = path.resolve(targetRoot, target.pagesDir || 'app')
    if (fs.existsSync(appDir)) {
      for (const f of walkFiles(appDir, ['.tsx', '.jsx', '.ts', '.js'])) {
        const rel = path.relative(appDir, f).replace(/\\/g, '/')
        if (/(?:^|\/)page\.(tsx|jsx|ts|js)$/.test(rel)) {
          const clean = rel.replace(/(?:^|\/)page\.(tsx|jsx|ts|js)$/, '').replace(/\([^)]+\)\/?/g, '')
          routes.add('/' + clean.replace(/\/+$/, ''))
        }
      }
    }
    const pagesDir = path.resolve(targetRoot, 'pages')
    if (fs.existsSync(pagesDir)) {
      for (const f of walkFiles(pagesDir, ['.tsx', '.jsx'])) {
        const rel = path.relative(pagesDir, f).replace(/\\/g, '/').replace(/\.(tsx|jsx)$/, '')
        if (!rel.startsWith('api/') && !/^_/.test(rel)) {
          routes.add('/' + rel.replace(/\/index$/, ''))
        }
      }
    }
    return [...routes].sort()
  }

  const candidateDirs = [
    target.pagesDir ? path.resolve(targetRoot, target.pagesDir) : null,
    path.join(targetRoot, 'views'),
    path.join(targetRoot, 'pages'),
  ].filter(Boolean)

  for (const dir of candidateDirs) {
    if (!fs.existsSync(dir)) continue
    for (const f of walkFiles(dir, ['.vue', '.tsx', '.jsx'])) {
      const base = path.basename(f)
      if (/^(401|404|redirect|index\.d)$/i.test(base.replace(/\.\w+$/, '')) && dir === path.join(targetRoot, 'views')) {
        if (/^(401|404)/.test(base)) continue
      }
      if (relStartsComponentOnly(f, dir)) continue
      const rel = path.relative(dir, f).replace(/\\/g, '/').replace(/\.(vue|tsx|jsx)$/, '')
      if (rel.startsWith('error/') || rel.startsWith('redirect/') || rel.startsWith('components/')) continue
      routes.add('/' + rel.replace(/\/index$/, ''))
    }
  }

  if (target.routesFile) {
    const rf = path.resolve(targetRoot, target.routesFile)
    if (fs.existsSync(rf)) {
      const txt = fs.readFileSync(rf, 'utf8')
      for (const m of txt.matchAll(/path:\s*['"`](\/[a-zA-Z0-9_/:.-]*)['"`]/g)) {
        if (!m[1].includes('*')) routes.add(m[1])
      }
    }
  }

  return [...routes].sort()
}

function relStartsComponentOnly(filePath, rootDir) {
  const rel = path.relative(rootDir, filePath).replace(/\\/g, '/')
  return rel.includes('/components/')
}

function discoverApis(target, targetRoot) {
  const apis = []
  const seen = new Set()
  const apiDir = path.resolve(targetRoot, target.apiDir || 'api')
  const files = target.apiGlob
    ? walkFiles(targetRoot, ['.ts', '.js', '.mjs']).filter((f) =>
        globToRegex(target.apiGlob).test(path.relative(targetRoot, f).replace(/\\/g, '/')),
      )
    : walkFiles(apiDir, ['.ts', '.js', '.mjs']).filter((f) => !/[\\/]types[\\/]/.test(f) && !f.endsWith('.d.ts'))

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8')
    const relFile = path.relative(targetRoot, file).replace(/\\/g, '/')
    const fnRegex = /export\s+(?:async\s+)?function\s+(\w+)[\s\S]*?(?=\nexport\s|$)/g
    let matchedAnyFn = false

    for (const m of content.matchAll(fnRegex)) {
      matchedAnyFn = true
      const fnName = m[1]
      const body = m[0]
      const urlMatch = body.match(/(?:url:\s*|http\.\w+(?:<[^>]+>)?\(\s*|request\.\w+(?:<[^>]+>)?\(\s*|fetch\(\s*)['"`](\/[^'"`\s?]+)['"`]/)
        || body.match(/['"`](\/(?:api|app-api|admin|v\d+|auth|system)[^'"`\s?]*)['"`]/)
      if (!urlMatch) continue
      const methodMatch = body.match(/method:\s*['"](\w+)['"]|(?:http|request|axios)\.(get|post|put|delete|patch)\s*(?:<|\()/i)
      const method = (methodMatch?.[1] || methodMatch?.[2] || 'GET').toUpperCase()
      const url = urlMatch[1]
      const dedupKey = `${method}:${url}`
      if (seen.has(dedupKey)) continue
      seen.add(dedupKey)
      apis.push({ method, url, fn: fnName, file: relFile })
    }

    if (!matchedAnyFn) {
      for (const m of content.matchAll(/['"`](\/(?:api|app-api|admin|v\d+)[^'"`\s?]*)['"`]/g)) {
        const url = m[1]
        const dedupKey = `REQ:${url}`
        if (seen.has(dedupKey)) continue
        seen.add(dedupKey)
        apis.push({ method: 'REQ', url, fn: path.basename(file), file: relFile })
      }
    }
  }

  return apis
}

function isApiCovered(apiEntry, e2eText) {
  const rawUrl = apiEntry.url
  if (!rawUrl.includes('${')) {
    return e2eText.includes(rawUrl)
  }
  const parts = rawUrl.split(/\$\{[^}]+\}/)
  const prefix = parts[0]
  const suffix = parts.slice(1).join('[^\\n\'`"\\s]+')
  const re = new RegExp(prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^\\n\'`"\\s]*' + suffix)
  return re.test(e2eText)
}

function isPageCovered(pageRoute, e2eText) {
  if (e2eText.includes(pageRoute)) return true
  const withoutLeading = pageRoute.replace(/^\//, '')
  if (withoutLeading && (e2eText.includes(`'${withoutLeading}/index'`) || e2eText.includes(`'${withoutLeading}'`))) {
    return true
  }
  return false
}

export async function auditCoverage(config, cwd = process.cwd()) {
  const testDirAbs = path.resolve(cwd, config.testDir || './tests')
  const testHelperDirs = [testDirAbs, path.resolve(cwd, 'src')].filter((d) => fs.existsSync(d))
  const e2eFiles = testHelperDirs.flatMap((d) => walkFiles(d, ['.ts', '.js', '.mjs']))
  const e2eText = e2eFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n')

  const targetsOut = []
  let pagesTotal = 0
  let pagesCovered = 0
  let apisTotal = 0
  let apisCovered = 0

  for (const target of config.targets || []) {
    const targetRoot = path.resolve(cwd, target.rootDir)
    const framework = detectFramework(targetRoot, target.framework)
    const pages = discoverPages(target, framework, targetRoot)
    const apis = discoverApis(target, targetRoot)

    const untestedPages = pages.filter((p) => !isPageCovered(p, e2eText))
    const untestedApis = apis.filter((a) => !isApiCovered(a, e2eText))

    const pCov = pages.length - untestedPages.length
    const aCov = apis.length - untestedApis.length
    pagesTotal += pages.length
    pagesCovered += pCov
    apisTotal += apis.length
    apisCovered += aCov

    targetsOut.push({
      id: target.id,
      name: target.name || target.id,
      framework,
      rootDir: targetRoot,
      pagesTotal: pages.length,
      pagesCovered: pCov,
      untestedPages,
      apisTotal: apis.length,
      apisCovered: aCov,
      untestedApis,
    })
  }

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      targets: targetsOut.length,
      pagesTotal,
      pagesCovered,
      apisTotal,
      apisCovered,
    },
    targets: targetsOut,
  }
}
