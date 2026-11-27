export class ApiClientError extends Error {
  constructor(message, details = {}) {
    super(message)
    this.name = 'ApiClientError'
    this.status = details.status ?? 0
    this.code = details.code ?? details.status ?? 0
    this.errorCode = details.errorCode
    this.raw = details.raw
  }
}

async function parseJsonSafely(res) {
  const text = await res.text().catch(() => '')
  if (!text) return null
  try {
    return JSON.parse(text)
  }
  catch {
    return { rawText: text }
  }
}

export async function sendJsonRequest(request, method, url, options = {}) {
  const filteredParams = {}
  if (options.params) {
    for (const [k, v] of Object.entries(options.params)) {
      if (v !== undefined && v !== null && v !== '') {
        filteredParams[k] = v
      }
    }
  }

  const res = await request.fetch(url, {
    method,
    headers: {
      Accept: 'application/json',
      ...(options.data !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    params: Object.keys(filteredParams).length > 0 ? filteredParams : undefined,
    data: options.data,
  })

  const body = await parseJsonSafely(res)
  const status = res.status()
  const code = typeof body?.code === 'number' ? body.code : status
  const errorCode = typeof body?.errorCode === 'string' ? body.errorCode : undefined
  const message = String(body?.msg || body?.message || res.statusText() || `HTTP ${status}`)
  const data = body && typeof body === 'object' && 'data' in body ? body.data : body

  return {
    status,
    ok: status >= 200 && status < 300,
    code,
    errorCode,
    message,
    data,
    raw: body,
  }
}

export function assertBizSuccess(res, contextLabel, successCodes = [0, 200]) {
  const isSuccess = res.ok && successCodes.includes(res.code)
  if (!isSuccess) {
    throw new ApiClientError(
      `[${contextLabel}] Request failed (status=${res.status}, code=${res.code}, errorCode=${res.errorCode ?? '-'}): ${res.message}`,
      {
        status: res.status,
        code: res.code,
        errorCode: res.errorCode,
        raw: res.raw,
      },
    )
  }
  return res.data
}

export function extractPageItems(payload) {
  if (!payload || typeof payload !== 'object') {
    return { total: 0, items: [] }
  }
  const items = Array.isArray(payload.rows)
    ? payload.rows
    : Array.isArray(payload.list)
      ? payload.list
      : Array.isArray(payload.records)
        ? payload.records
        : Array.isArray(payload.items)
          ? payload.items
          : []
  const total = typeof payload.total === 'number' ? payload.total : items.length
  return { total, items }
}
