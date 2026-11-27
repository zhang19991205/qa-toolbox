export function qaMeta(testInfo, meta) {
  if (!testInfo || !Array.isArray(testInfo.annotations) || !meta) return
  testInfo.annotations.push({
    type: 'qa-meta',
    description: JSON.stringify(meta),
  })
}

export function extractQaMeta(annotations = []) {
  if (!Array.isArray(annotations)) return null
  for (let i = annotations.length - 1; i >= 0; i--) {
    const ann = annotations[i]
    if (ann?.type === 'qa-meta' && ann.description) {
      try {
        return JSON.parse(ann.description)
      }
      catch {
        return null
      }
    }
  }
  return null
}
