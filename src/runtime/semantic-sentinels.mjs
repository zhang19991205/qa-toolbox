function compileMatcher(pattern) {
  if (pattern instanceof RegExp) {
    const safeRe = new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, ''))
    return {
      label: String(pattern),
      test: (text) => safeRe.test(text),
    }
  }
  const needle = String(pattern)
  return {
    label: needle,
    test: (text) => text.includes(needle),
  }
}

function normalizeMatchers(input) {
  if (input === undefined || input === null) return []
  const list = Array.isArray(input) ? input : [input]
  return list.map(compileMatcher)
}

function compileUrlRegex(pattern) {
  if (pattern instanceof RegExp) {
    return new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, ''))
  }
  const escaped = String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(escaped)
}

function urlMatchesPattern(url, pattern) {
  if (pattern instanceof RegExp) {
    return new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, '')).test(url)
  }
  return String(url).includes(String(pattern))
}

async function pollUntil(fn, timeoutMs, intervalMs = 100) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await fn()) return true
    await new Promise((r) => setTimeout(r, intervalMs))
  }
  return Boolean(await fn())
}

/**
 * Intercept a target API endpoint, mutate numeric/copy/config values in its JSON response,
 * and assert the rendered DOM reflects the mutated value without retaining hardcoded copy.
 */
export async function probeDynamicBinding(page, contextLabel, options = {}) {
  const {
    urlPattern,
    mutateBody,
    navigate,
    expectText,
    forbidText,
    rootSelector = 'body',
    timeoutMs = 6000,
    method,
  } = options

  if (!urlPattern || typeof mutateBody !== 'function' || typeof navigate !== 'function') {
    throw new Error(`[${contextLabel}] probeDynamicBinding requires urlPattern, mutateBody, and navigate options`)
  }

  const expectMatchers = normalizeMatchers(expectText)
  if (expectMatchers.length === 0) {
    throw new Error(`[${contextLabel}] probeDynamicBinding requires at least one expectText matcher`)
  }
  const forbidMatchers = normalizeMatchers(forbidText)

  let interceptCount = 0
  const predicate = (urlObj) => urlMatchesPattern(urlObj.href, urlPattern)
  const handler = async (route) => {
    const req = route.request()
    if (method && req.method().toUpperCase() !== String(method).toUpperCase()) {
      await route.fallback()
      return
    }

    const response = await route.fetch()
    const status = response.status()
    const headers = response.headers()
    const rawBody = await response.text()

    let parsed
    try {
      parsed = JSON.parse(rawBody)
    }
    catch {
      await route.fulfill({ status, headers, body: rawBody })
      return
    }

    const cloned = structuredClone(parsed)
    const mutatedResult = await mutateBody(cloned)
    const finalBody = mutatedResult === undefined ? cloned : mutatedResult
    interceptCount += 1

    await route.fulfill({
      status,
      contentType: 'application/json; charset=utf-8',
      body: JSON.stringify(finalBody),
    })
  }

  await page.route(predicate, handler)
  try {
    const deadline = Date.now() + Number(timeoutMs)
    await navigate()

    while (interceptCount === 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 50))
    }

    if (interceptCount === 0) {
      throw new Error(`[${contextLabel}] Probe endpoint (${String(urlPattern)}) was never requested during navigation`)
    }

    let latestText = ''
    let missing = []
    let forbiddenHits = []

    const remainingMs = Math.max(150, deadline - Date.now())
    const passed = await pollUntil(async () => {
      latestText = await page.evaluate((sel) => {
        const root = document.querySelector(sel) || document.body
        return (root?.innerText || '').trim()
      }, rootSelector)

      missing = expectMatchers.filter((m) => !m.test(latestText))
      forbiddenHits = forbidMatchers.filter((m) => m.test(latestText))
      return missing.length === 0 && forbiddenHits.length === 0
    }, remainingMs, 80)

    if (!passed) {
      const reasons = []
      if (missing.length > 0) {
        reasons.push(`missing expected UI text [${missing.map((m) => m.label).join(', ')}]`)
      }
      if (forbiddenHits.length > 0) {
        reasons.push(`hardcoded/stale text still rendered [${forbiddenHits.map((m) => m.label).join(', ')}]`)
      }
      const snippet = latestText.replace(/\s+/g, ' ').slice(0, 180)
      throw new Error(
        `[${contextLabel}] Hardcoded or stale UI detected after mutating API response (${interceptCount} intercepted): ${reasons.join('; ')}. Rendered snippet: "${snippet}"`,
      )
    }

    return { interceptCount, text: latestText }
  }
  finally {
    await page.unroute(predicate, handler).catch(() => {})
  }
}

/**
 * Verify required initial requests fired on page mount and check that a displayed
 * metric/badge does not show stale initial defaults (e.g. "0") that drift after an interaction.
 */
export async function assertHydrationConsistency(page, contextLabel, options = {}) {
  const {
    sentinel,
    requiredInitialRequests = [],
    readMetric,
    expectedValue,
    triggerAction,
    settleMs = 400,
    timeoutMs = 4000,
  } = options

  if (typeof readMetric !== 'function') {
    throw new Error(`[${contextLabel}] assertHydrationConsistency requires a readMetric function`)
  }

  if (sentinel && Array.isArray(requiredInitialRequests) && requiredInitialRequests.length > 0) {
    await sentinel.assertRequestsFiredAsync(requiredInitialRequests, contextLabel, { timeoutMs })
  }

  const initialValue = await readMetric()
  if (expectedValue !== undefined && String(initialValue).trim() !== String(expectedValue).trim()) {
    throw new Error(
      `[${contextLabel}] First-screen metric mismatch: rendered "${initialValue}", expected "${expectedValue}"`,
    )
  }

  let afterValue = initialValue
  if (typeof triggerAction === 'function') {
    await triggerAction()
    await page.waitForTimeout(Number(settleMs))
    if (typeof sentinel?.waitSettled === 'function') {
      await sentinel.waitSettled()
    }
    afterValue = await readMetric()

    if (String(initialValue).trim() !== String(afterValue).trim()) {
      throw new Error(
        `[${contextLabel}] First-screen hydration drift detected: initial value was "${initialValue}" but changed to "${afterValue}" after interaction (likely missing initial API request on mount).`,
      )
    }

    if (expectedValue !== undefined && String(afterValue).trim() !== String(expectedValue).trim()) {
      throw new Error(
        `[${contextLabel}] Metric mismatch after interaction: rendered "${afterValue}", expected "${expectedValue}"`,
      )
    }
  }

  return { initialValue, afterValue }
}

/**
 * Verify unauthenticated access redirects to login cleanly, returns to the protected route
 * after login, and clicking back does NOT bounce back into the login screen.
 */
export async function assertAuthRedirectCleanBackStack(page, contextLabel, options = {}) {
  const {
    entryUrl,
    protectedUrl,
    navigateToProtected,
    loginUrlPattern,
    performLogin,
    targetUrlPattern,
    triggerBack,
    expectedBackUrlPattern,
    timeoutMs = 10000,
    settleMs = 500,
  } = options

  if (!loginUrlPattern || !targetUrlPattern || typeof performLogin !== 'function') {
    throw new Error(
      `[${contextLabel}] assertAuthRedirectCleanBackStack requires loginUrlPattern, targetUrlPattern, and performLogin`,
    )
  }
  if (!protectedUrl && typeof navigateToProtected !== 'function') {
    throw new Error(
      `[${contextLabel}] assertAuthRedirectCleanBackStack requires protectedUrl or navigateToProtected`,
    )
  }

  const loginRe = compileUrlRegex(loginUrlPattern)
  const targetRe = compileUrlRegex(targetUrlPattern)
  const expectedBackRe = expectedBackUrlPattern ? compileUrlRegex(expectedBackUrlPattern) : null

  if (entryUrl) {
    await page.goto(entryUrl, { waitUntil: 'domcontentloaded' })
  }

  if (typeof navigateToProtected === 'function') {
    await navigateToProtected(page)
  }
  else {
    await page.goto(protectedUrl, { waitUntil: 'domcontentloaded' })
  }

  const reachedLogin = await pollUntil(() => loginRe.test(page.url()), Number(timeoutMs), 100)
  if (!reachedLogin) {
    throw new Error(
      `[${contextLabel}] Unauthenticated access to ${protectedUrl || 'protected route'} was not intercepted to login (${loginRe}); current URL: ${page.url()}`,
    )
  }
  const loginUrl = page.url()

  await performLogin(page)

  const reachedTarget = await pollUntil(
    () => targetRe.test(page.url()) && !loginRe.test(page.url()),
    Number(timeoutMs),
    100,
  )
  if (!reachedTarget) {
    throw new Error(
      `[${contextLabel}] Post-login redirect did not land on protected target (${targetRe}); current URL: ${page.url()}`,
    )
  }
  const targetUrl = page.url()

  if (typeof triggerBack === 'function') {
    await triggerBack(page)
  }
  else {
    await page.goBack()
  }
  await page.waitForTimeout(Number(settleMs))

  const afterBackUrl = page.url()
  if (loginRe.test(afterBackUrl)) {
    throw new Error(
      `[${contextLabel}] Auth redirect back-stack pollution detected: clicking back from "${targetUrl}" bounced back to login page "${afterBackUrl}". Use redirectTo / router.replace instead of navigateTo / router.push.`,
    )
  }

  if (expectedBackRe && !expectedBackRe.test(afterBackUrl)) {
    throw new Error(
      `[${contextLabel}] Unexpected URL after back navigation: "${afterBackUrl}" (expected ${expectedBackRe})`,
    )
  }

  return { loginUrl, targetUrl, afterBackUrl }
}
