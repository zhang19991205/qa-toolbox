import { getMessages } from './i18n.mjs'

function stripAnsi(str) {
  return String(str || '').replace(/\x1b\[[0-9;]*m/g, '')
}

export function renderBugTicketsMd(ledger, lang = 'zh-CN') {
  const t = getMessages(lang)
  const modules = ledger.modules || []
  const failedCases = []

  for (const mod of modules) {
    for (const c of mod.cases || []) {
      if (c.status === 'fail') {
        failedCases.push({ moduleId: mod.id, moduleName: mod.name, ...c })
      }
    }
  }

  const lines = [
    `# ${ledger.meta?.project || 'Project'} — ${t.bugTitle}`,
    '',
    `- Updated: ${ledger.meta?.updatedAt || new Date().toISOString().slice(0, 10)}`,
    `- Baseline: ${ledger.meta?.baseline || '-'}`,
    `- Failed Cases Count: ${failedCases.length}`,
    '',
  ]

  if (failedCases.length === 0) {
    lines.push(t.bugEmpty, '')
    return lines.join('\n')
  }

  failedCases.forEach((fc, index) => {
    lines.push(`## ${index + 1}. [${fc.id}] ${fc.title}`)
    lines.push(`- **Module**: ${fc.moduleId} ${fc.moduleName}`)
    lines.push(`- **Suite / Duration**: \`${fc.suite}\` (${fc.duration || '-'})`)
    if (fc.specPath) lines.push(`- **Spec**: \`${fc.specPath}\``)
    if (Array.isArray(fc.steps) && fc.steps.length > 0) {
      lines.push('- **Steps**:')
      for (const s of fc.steps) {
        lines.push(`  - ${s}`)
      }
    }
    const err = stripAnsi(fc.errorDetail || fc.note || 'Assertion failed without extra details')
    lines.push('- **Observed Error**:')
    lines.push('```text')
    lines.push(err.slice(0, 1500))
    lines.push('```')
    lines.push('')
  })

  return lines.join('\n')
}
