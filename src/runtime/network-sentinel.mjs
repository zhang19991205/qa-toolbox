function compileIgnorePattern(pattern) {
  if (pattern instanceof RegExp) return pattern
  return new RegExp(String(pattern))
}

/**
 * Attach a runtime network sentinel to Playwright Page to catch silent HTTP>=400
 * errors, HTTP-200 business error envelopes (e.g. code !== 200/0), and slow APIs.
 */
export function attachNetworkSentinel(page, options = {}) {
  const enabled = options.enabled !== false
  const successCodes = new Set((options.successCodes ?? [0, 200]).map((c) => Number(c)))
  const codeField = options.codeField || 'code'
  const messageField = options.messageField || 'msg'
  const slowApiMs = Number(options.slowApiMs ?? 3000)
  const failOnSlow = Boolean(options.failOnSlow)
  const ignoreStatuses = new Set(options.ignoreStatuses || [])
  const ignoreRegexes = (options.ignoreUrlPatterns || [
    '/favicon\\.ico',
    '\\.(?:png|jpe?g|gif|webp|svg|woff2?|css|js|map)(?:\\?|$)',
  ]).map(compileIgnorePattern)

  const startTimes = new WeakMap()
  const requests = []
  const failures = []
  const slowRequests = []
  const inFlight = new Set()
  let paused = false
  let detached = false

  function shouldIgnore(url) {
    if (!url || !/^https?:\/\//i.test(url)) return true
    return ignoreRegexes.some((re) => re.test(url))
  }

  function matchUrlPattern(url, pattern) {
    if (pattern instanceof RegExp) {
      return new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, '')).test(url)
    }
    return String(url).includes(String(pattern))
  }

  function findRequests(pattern, findOptions = {}) {
    const methodFilter = findOptions.method ? String(findOptions.method).toUpperCase() : ''
    return requests.filter((r) => {
      if (methodFilter && r.method.toUpperCase() !== methodFilter) return false
      return matchUrlPattern(r.url, pattern)
    })
  }

  function normalizeRequiredSpec(spec) {
    if (typeof spec === 'string' || spec instanceof RegExp) {
      return { url: spec, method: '', label: String(spec) }
    }
    const methodLabel = spec.method ? `${String(spec.method).toUpperCase()} ` : ''
    return {
      url: spec.url,
      method: spec.method ? String(spec.method).toUpperCase() : '',
      label: spec.label || `${methodLabel}${String(spec.url)}`,
    }
  }

  const onRequest = (req) => {
    startTimes.set(req, Date.now())
  }

  const onResponse = (res) => {
    if (!enabled || paused || detached) return
    const req = res.request()
    const url = res.url()
    if (shouldIgnore(url)) return

    const startedAt = startTimes.get(req)
    const durationMs = typeof startedAt === 'number' ? Math.max(0, Date.now() - startedAt) : 0
    const status = res.status()
    const method = req.method()
    const timestamp = new Date().toISOString()
    const headers = res.headers() || {}
    const contentType = String(headers['content-type'] || '').toLowerCase()

    const record = {
      url,
      method,
      status,
      durationMs,
      timestamp,
      resourceType: req.resourceType(),
      body: undefined,
    }
    requests.push(record)

    if (slowApiMs > 0 && durationMs > slowApiMs && (contentType.includes('json') || req.resourceType() === 'xhr' || req.resourceType() === 'fetch')) {
      slowRequests.push({ url, method, status, durationMs, timestamp })
    }

    if (ignoreStatuses.has(status)) return

    if (status >= 400) {
      failures.push({
        url,
        method,
        status,
        reason: `HTTP ${status}`,
        durationMs,
        timestamp,
      })
      return
    }

    if (contentType.includes('application/json') || contentType.includes('+json')) {
      const p = res
        .json()
        .then((body) => {
          record.body = body
          if (!body || typeof body !== 'object' || Array.isArray(body)) return
          if (!(codeField in body)) return
          const rawCode = body[codeField]
          if (typeof rawCode === 'number' && !successCodes.has(rawCode)) {
            const msg = String(body[messageField] || body.message || `Business code ${rawCode}`)
            failures.push({
              url,
              method,
              status,
              bizCode: rawCode,
              bizMessage: msg,
              reason: `HTTP ${status} with ${codeField}=${rawCode}: ${msg}`,
              durationMs,
              timestamp,
            })
          }
        })
        .catch(() => {})
        .finally(() => inFlight.delete(p))
      inFlight.add(p)
    }
  }

  page.on('request', onRequest)
  page.on('response', onResponse)

  async function waitSettled() {
    if (inFlight.size > 0) {
      await Promise.allSettled([...inFlight])
    }
  }

  return {
    pause() {
      paused = true
    },
    resume() {
      paused = false
    },
    clear() {
      requests.length = 0
      failures.length = 0
      slowRequests.length = 0
    },
    waitSettled,
    getRecordedRequests() {
      return [...requests]
    },
    findRequests,
    assertRequestsFired(requiredPatterns = [], contextLabel = 'NetworkSentinel') {
      const specs = (Array.isArray(requiredPatterns) ? requiredPatterns : [requiredPatterns]).map(normalizeRequiredSpec)
      const missing = specs.filter((spec) => findRequests(spec.url, { method: spec.method }).length === 0)
      if (missing.length > 0) {
        const observed = requests.slice(0, 15).map((r) => `  - [${r.method}] ${r.url} (${r.status})`).join('\n') || '  (none)'
        throw new Error(
          `[${contextLabel}] Missing ${missing.length} required initial/expected request(s): ${missing.map((m) => m.label).join(', ')}\nObserved requests (${requests.length} total, showing up to 15):\n${observed}`,
        )
      }
    },
    async assertRequestsFiredAsync(requiredPatterns = [], contextLabel = 'NetworkSentinel', waitOptions = {}) {
      const specs = (Array.isArray(requiredPatterns) ? requiredPatterns : [requiredPatterns]).map(normalizeRequiredSpec)
      const timeoutMs = Number(waitOptions.timeoutMs ?? 3000)
      const deadline = Date.now() + timeoutMs
      while (Date.now() < deadline) {
        await waitSettled()
        const allMatched = specs.every((spec) => findRequests(spec.url, { method: spec.method }).length > 0)
        if (allMatched) return
        await new Promise((r) => setTimeout(r, 100))
      }
      await waitSettled()
      this.assertRequestsFired(requiredPatterns, contextLabel)
    },
    getFailures() {
      return [...failures]
    },
    getSlowRequests() {
      return [...slowRequests]
    },
    getSummary() {
      return {
        requestCount: requests.length,
        failureCount: failures.length,
        slowCount: slowRequests.length,
        failures: [...failures],
        slowRequests: [...slowRequests],
      }
    },
    async assertNoSilentFailuresAsync(contextLabel = 'NetworkSentinel') {
      await waitSettled()
      this.assertNoSilentFailures(contextLabel)
    },
    assertNoSilentFailures(contextLabel = 'NetworkSentinel') {
      const issues = [...failures]
      if (failOnSlow) {
        for (const s of slowRequests) {
          issues.push({
            ...s,
            reason: `Slow API (${s.durationMs}ms > ${slowApiMs}ms)`,
          })
        }
      }
      if (issues.length > 0) {
        const lines = issues.map((f, idx) => `${idx + 1}. [${f.method}] ${f.url} -> ${f.reason}`)
        throw new Error(`[${contextLabel}] Detected ${issues.length} network failure(s):\n${lines.join('\n')}`)
      }
    },
    detach() {
      detached = true
      page.off('request', onRequest)
      page.off('response', onResponse)
    },
  }
}

export async function expectInitialRequests(sentinel, requiredPatterns, contextLabel = 'InitialRequests', options = {}) {
  if (!sentinel || typeof sentinel.assertRequestsFiredAsync !== 'function') {
    throw new Error(`[${contextLabel}] Invalid NetworkSentinel handle passed to expectInitialRequests`)
  }
  return sentinel.assertRequestsFiredAsync(requiredPatterns, contextLabel, options)
}
