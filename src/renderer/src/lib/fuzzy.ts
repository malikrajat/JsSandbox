export function fuzzyScore(query: string, text: string): number | null {
  const needle = query.trim().toLowerCase()
  const haystack = text.toLowerCase()
  if (!needle) return 0
  let index = 0
  let score = 0
  let lastMatch = -1
  for (const character of needle) {
    const found = haystack.indexOf(character, index)
    if (found === -1) return null
    if (found === lastMatch + 1) score += 3
    else score += 1
    if (found === 0) score += 2
    lastMatch = found
    index = found + 1
  }
  return score - haystack.length * 0.01
}
