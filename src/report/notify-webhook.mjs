export function buildWebhookPayload({ provider = 'feishu', ledger, lang = 'zh-CN' }) {
  const modules = ledger?.modules || []
  const allCases = modules.flatMap((m) => m.cases || [])
  const e2e = allCases.filter((c) => c.suite !== 'unit')
  const passed = e2e.filter((c) => c.status === 'pass').length
  const failed = e2e.filter((c) => c.status === 'fail')
  const project = ledger?.meta?.project || 'QA-Toolbox Project'
  const statusTag = failed.length === 0 ? 'ALL PASSED' : `${failed.length} FAILED`
  const failedLines = failed.slice(0, 5).map((f) => `- [${f.id}] ${f.title}`).join('\n')

  const text = lang === 'en-US'
    ? `[qa-toolbox] ${project} | ${statusTag}\nPassed: ${passed}/${e2e.length} across ${modules.length} module(s)\n${failedLines ? `Failures:\n${failedLines}` : 'No open failures.'}`
    : `[qa-toolbox] ${project} | ${statusTag}\n通过汇总: ${passed}/${e2e.length}（覆盖 ${modules.length} 个模块）\n${failedLines ? `失败用例:\n${failedLines}` : '全部自动化用例通过，无失败项。'}`

  if (provider === 'wecom') {
    return { msgtype: 'markdown', markdown: { content: text } }
  }
  if (provider === 'slack') {
    return { text }
  }
  if (provider === 'feishu') {
    return { msg_type: 'text', content: { text } }
  }
  return { project, passed, total: e2e.length, failedCount: failed.length, text }
}

export async function sendWebhookNotification({ webhookUrl, provider = 'feishu', ledger, lang = 'zh-CN' }) {
  if (!webhookUrl) {
    throw new Error('webhookUrl is required to send notification.')
  }
  const payload = buildWebhookPayload({ provider, ledger, lang })
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const body = await res.text().catch(() => '')
  return { ok: res.ok, status: res.status, body }
}
