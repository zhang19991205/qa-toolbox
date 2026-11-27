function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function compilePattern(pattern) {
  if (pattern instanceof RegExp) {
    return new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, ''))
  }
  return new RegExp(String(pattern), 'i')
}

function normalizeMediaToken(rawUrl) {
  const s = String(rawUrl || '').trim()
  if (!s) return ''
  try {
    const parsed = new URL(s, 'http://127.0.0.1')
    return decodeURIComponent(parsed.pathname)
  }
  catch {
    return s.split('#')[0].split('?')[0]
  }
}

function extractComparableForms(rawUrl) {
  const s = String(rawUrl || '').trim()
  if (!s) return []
  const forms = new Set([s])
  const noHash = s.split('#')[0]
  const noQuery = noHash.split('?')[0]
  if (noQuery) forms.add(noQuery)
  try {
    const u = new URL(s, 'http://127.0.0.1')
    forms.add(u.pathname)
    try {
      forms.add(decodeURIComponent(u.pathname))
    }
    catch {}
  }
  catch {}
  return [...forms].filter(Boolean)
}

function mediaUrlMatches(renderedUrl, expectedUrl) {
  const renderedForms = extractComparableForms(renderedUrl)
  const expectedForms = extractComparableForms(expectedUrl)
  for (const rf of renderedForms) {
    for (const ef of expectedForms) {
      if (rf === ef) return true
      if (ef.startsWith('/') && rf.endsWith(ef)) return true
      if (rf.startsWith('/') && ef.endsWith(rf)) return true
    }
  }
  return normalizeMediaToken(renderedUrl) !== '' && normalizeMediaToken(renderedUrl) === normalizeMediaToken(expectedUrl)
}

/**
 * Scope click target to currently visible SPA DOM nodes so hidden keep-alive tabs
 * (e.g. UniApp/Vue keep-alive panes) cannot hijack clicks.
 */
export function visibleClickableByExactText(page, text) {
  const exactRegex = new RegExp(`^${escapeRegex(text)}$`)
  return page.locator('a:visible, button:visible, [role="button"]:visible, uni-view:visible, div:visible, span:visible')
    .filter({ hasText: exactRegex })
    .first()
}

export function visibleTextLocator(page, textOrRegex) {
  const matcher = textOrRegex instanceof RegExp ? textOrRegex : new RegExp(escapeRegex(textOrRegex))
  return page.locator(':visible').filter({ hasText: matcher }).first()
}

export function assertNoUncaughtPageErrors(errors, contextLabel) {
  if (Array.isArray(errors) && errors.length > 0) {
    throw new Error(`[${contextLabel}] Uncaught runtime errors (${errors.length}):\n${errors.join('\n')}`)
  }
}

export async function assertNoHorizontalOverflow(page, contextLabel, options = {}) {
  const viewports = Array.isArray(options.viewports) && options.viewports.length > 0 ? options.viewports : [480]
  const maxOverflowPx = Number(options.maxOverflowPx ?? 2)
  const origSize = page.viewportSize()

  try {
    for (const width of viewports) {
      const height = width <= 540 ? 844 : 900
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(100)
      const metrics = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      }))
      const overflow = metrics.scrollW - metrics.clientW
      if (overflow > maxOverflowPx) {
        throw new Error(
          `[${contextLabel}] Horizontal overflow at ${width}px viewport: scrollWidth=${metrics.scrollW} > clientWidth=${metrics.clientW} (overflow=${overflow}px > ${maxOverflowPx}px)`,
        )
      }
    }
  }
  finally {
    if (origSize) {
      await page.setViewportSize(origSize).catch(() => {})
    }
  }
}

const DEFAULT_DIRTY_RE = /\bNaN\b|\bundefined\b|\[object Object\]|Invalid Date|¥\s*null|¥\s*NaN|\$\s*NaN/i

/**
 * Collect visible loaded <img> URLs and CSS background-image url(...) values
 * (including UniApp <uni-image> inner divs).
 */
export async function collectRenderedMediaUrls(page, options = {}) {
  const rootSelector = options.rootSelector || 'body'
  const raw = await page.evaluate((sel) => {
    const root = document.querySelector(sel) || document.body
    const items = []

    for (const img of Array.from(root?.querySelectorAll('img') || [])) {
      const visible = Boolean(img.offsetParent || img.getBoundingClientRect().width > 0)
      items.push({
        src: (img.getAttribute('src') || '').trim(),
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        visible,
        source: 'img',
      })
    }

    const bgUrlRe = /url\(\s*(?:(['"])(.*?)\1|([^)'"\s]+))\s*\)/gi
    for (const el of Array.from(root?.querySelectorAll('*') || [])) {
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) continue
      const style = window.getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue
      const bg = style.backgroundImage || ''
      if (!bg || bg === 'none' || !bg.includes('url(')) continue
      bgUrlRe.lastIndex = 0
      let match
      while ((match = bgUrlRe.exec(bg)) !== null) {
        const extracted = (match[2] ?? match[3] ?? '').trim()
        if (!extracted || extracted === 'none') continue
        items.push({
          src: extracted,
          complete: true,
          naturalWidth: 1,
          visible: true,
          source: 'background-image',
        })
      }
    }

    return items
  }, rootSelector)

  const brokenImgs = raw.filter(
    (item) => item.source === 'img' && item.visible && item.src && !item.src.startsWith('data:') && item.complete && item.naturalWidth === 0,
  )

  const loadedUrls = raw
    .filter((item) => item.visible && item.src && (item.source === 'background-image' || (item.complete && item.naturalWidth > 0)))
    .map((item) => item.src)

  return {
    items: raw,
    brokenImgs,
    urls: [...new Set(loadedUrls)],
  }
}

/**
 * Wait briefly for SPA root mount, then inspect rendered text and images for dirty
 * placeholders, broken images, fallback images, and optional horizontal overflow.
 */
export async function assertDomDisplayQuality(page, contextLabel, options = {}) {
  const rootSelector = options.rootSelector || 'body'
  const dirtyRegex = options.dirtyRegex || DEFAULT_DIRTY_RE
  const allowEmptyText = Boolean(options.allowEmptyText)
  const fallbackPatterns = (Array.isArray(options.fallbackImagePatterns) ? options.fallbackImagePatterns : []).map(compilePattern)

  let snapshot = null
  const deadline = Date.now() + 8000
  while (Date.now() < deadline) {
    snapshot = await page.evaluate((sel) => {
      const root = document.querySelector(sel) || document.body
      const text = (root?.innerText || '').trim()
      const imgs = Array.from(root?.querySelectorAll('img') || []).map((img) => ({
        src: img.getAttribute('src') || '',
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        visible: Boolean(img.offsetParent || img.getBoundingClientRect().width > 0),
      }))
      return { text, imgs }
    }, rootSelector)

    if (allowEmptyText || snapshot.text.length > 0) {
      break
    }
    await page.waitForTimeout(200)
  }

  if (!allowEmptyText && (!snapshot || snapshot.text.length === 0)) {
    throw new Error(`[${contextLabel}] Rendered empty page text inside selector "${rootSelector}"`)
  }

  const dirtyMatch = snapshot.text.match(dirtyRegex)
  if (dirtyMatch) {
    const idx = Math.max(0, dirtyMatch.index - 24)
    const snippet = snapshot.text.slice(idx, dirtyMatch.index + dirtyMatch[0].length + 24).replace(/\s+/g, ' ')
    throw new Error(`[${contextLabel}] Dirty placeholder "${dirtyMatch[0]}" detected in UI text: "...${snippet}..."`)
  }

  const brokenImgs = snapshot.imgs.filter(
    (img) => img.visible && img.src && !img.src.startsWith('data:') && img.complete && img.naturalWidth === 0,
  )
  if (brokenImgs.length > 0) {
    throw new Error(
      `[${contextLabel}] Detected ${brokenImgs.length} broken image(s): ${brokenImgs.map((i) => i.src).join(', ')}`,
    )
  }

  if (fallbackPatterns.length > 0 && !options.allowFallbackImages) {
    const media = await collectRenderedMediaUrls(page, { rootSelector })
    const fallbackHits = media.urls.filter((url) => fallbackPatterns.some((re) => re.test(url)))
    if (fallbackHits.length > 0) {
      throw new Error(`[${contextLabel}] Fallback/placeholder image detected: ${fallbackHits.join(', ')}`)
    }
  }

  if (options.checkOverflow) {
    await assertNoHorizontalOverflow(page, contextLabel, { viewports: options.viewports })
  }
}

/**
 * Verify rendered visible images / CSS background-image URLs match API expected URLs
 * and do not silently fall back to placeholder assets.
 */
export async function assertMediaBindings(page, contextLabel, options = {}) {
  const rootSelector = options.rootSelector || 'body'
  const expectedUrls = Array.isArray(options.expectedUrls) ? options.expectedUrls.filter(Boolean) : []
  const fallbackPatterns = (Array.isArray(options.fallbackPatterns) ? options.fallbackPatterns : []).map(compilePattern)
  const minMatchedCount = Number(options.minMatchedCount ?? expectedUrls.length)
  const timeoutMs = Number(options.timeoutMs ?? 6000)

  const deadline = Date.now() + timeoutMs
  let lastErrorReason = 'No visible matching media rendered'

  while (true) {
    const { brokenImgs, urls } = await collectRenderedMediaUrls(page, { rootSelector })
    const fallbackHits = fallbackPatterns.length > 0
      ? urls.filter((url) => fallbackPatterns.some((re) => re.test(url)))
      : []
    const matchedUrls = expectedUrls.filter((expected) => urls.some((rendered) => mediaUrlMatches(rendered, expected)))

    if (brokenImgs.length === 0 && fallbackHits.length === 0 && matchedUrls.length >= minMatchedCount) {
      return { renderedUrls: urls, matchedUrls }
    }

    if (brokenImgs.length > 0) {
      lastErrorReason = `Broken image(s): ${brokenImgs.map((i) => i.src).join(', ')}`
    }
    else if (fallbackHits.length > 0) {
      lastErrorReason = `Fallback/placeholder image rendered instead of expected media: ${fallbackHits.join(', ')}`
    }
    else {
      const missing = expectedUrls.filter((expected) => !matchedUrls.includes(expected))
      lastErrorReason = `Expected media URL(s) not rendered (matched ${matchedUrls.length}/${minMatchedCount}): missing [${missing.join(', ')}]; rendered [${urls.join(', ') || 'none'}]`
    }

    if (Date.now() >= deadline) {
      throw new Error(`[${contextLabel}] Media binding audit failed: ${lastErrorReason}`)
    }
    await page.waitForTimeout(150)
  }
}
