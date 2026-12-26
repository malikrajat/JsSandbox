export interface DiffLine {
  type: 'same' | 'add' | 'remove'
  text: string
  oldLine?: number
  newLine?: number
}

export interface DiffHunk {
  id: number
  oldStart: number
  oldCount: number
  newStart: number
  newCount: number
  lines: DiffLine[]
}

function splitLines(text: string): string[] {
  if (!text) return []
  return text.replace(/\r\n/g, '\n').split('\n')
}

function buildDiff(oldLines: string[], newLines: string[]): DiffLine[] {
  const n = oldLines.length
  const m = newLines.length
  const lcs = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lcs[i][j] =
        oldLines[i] === newLines[j]
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }

  const result: DiffLine[] = []
  let i = 0
  let j = 0
  let oldLine = 1
  let newLine = 1
  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      result.push({ type: 'same', text: oldLines[i], oldLine, newLine })
      i += 1
      j += 1
      oldLine += 1
      newLine += 1
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      result.push({ type: 'remove', text: oldLines[i], oldLine })
      i += 1
      oldLine += 1
    } else {
      result.push({ type: 'add', text: newLines[j], newLine })
      j += 1
      newLine += 1
    }
  }
  while (i < n) {
    result.push({ type: 'remove', text: oldLines[i], oldLine })
    i += 1
    oldLine += 1
  }
  while (j < m) {
    result.push({ type: 'add', text: newLines[j], newLine })
    j += 1
    newLine += 1
  }
  return result
}

export function diffLines(oldText: string, newText: string): DiffLine[] {
  return buildDiff(splitLines(oldText), splitLines(newText))
}

export function diffHunks(oldText: string, newText: string, context = 3): DiffHunk[] {
  const oldLines = splitLines(oldText)
  const newLines = splitLines(newText)
  const lines = buildDiff(oldLines, newLines)
  const changed = lines.map((line) => line.type !== 'same')
  if (!changed.some(Boolean)) return []

  const ranges: Array<[number, number]> = []
  for (let index = 0; index < lines.length; index += 1) {
    if (!changed[index]) continue
    const start = Math.max(0, index - context)
    const end = Math.min(lines.length - 1, index + context)
    const previous = ranges[ranges.length - 1]
    if (previous && start <= previous[1] + 1) {
      previous[1] = Math.max(previous[1], end)
    } else {
      ranges.push([start, end])
    }
  }

  let oldOffset = 0
  let newOffset = 0
  const positions = lines.map((line) => {
    const current = { oldStart: oldOffset, newStart: newOffset }
    oldOffset += line.type === 'add' ? 0 : 1
    newOffset += line.type === 'remove' ? 0 : 1
    return current
  })

  return ranges.map(([start, end], id) => {
    const slice = lines.slice(start, end + 1)
    const oldStart = positions[start].oldStart + 1
    const newStart = positions[start].newStart + 1
    const oldCount = slice.filter((line) => line.type !== 'add').length
    const newCount = slice.filter((line) => line.type !== 'remove').length
    return {
      id,
      oldStart,
      oldCount,
      newStart,
      newCount,
      lines: slice
    }
  })
}

export function applyHunks(
  oldText: string,
  newText: string,
  acceptedIds: number[],
  context = 3
): string {
  const accepted = new Set(acceptedIds)
  if (accepted.size === 0) return oldText
  const oldLines = splitLines(oldText)
  const newLines = splitLines(newText)
  const hunks = diffHunks(oldText, newText, context).filter((hunk) => accepted.has(hunk.id))
  if (hunks.length === 0) return oldText

  for (const hunk of [...hunks].sort((left, right) => right.oldStart - left.oldStart)) {
    const oldIndex = hunk.oldStart - 1
    const oldCount = hunk.lines.filter((line) => line.type !== 'add').length
    const newIndex = hunk.newStart - 1
    const newCount = hunk.lines.filter((line) => line.type !== 'remove').length
    oldLines.splice(oldIndex, oldCount, ...newLines.slice(newIndex, newIndex + newCount))
  }
  return oldLines.join('\n')
}

export function diffStats(
  oldText: string,
  newText: string
): { added: number; removed: number; changed: number } {
  const lines = diffLines(oldText, newText)
  const added = lines.filter((line) => line.type === 'add').length
  const removed = lines.filter((line) => line.type === 'remove').length
  return { added, removed, changed: added + removed }
}

export function diffCode(oldText: string, newText: string): DiffLine[] {
  return diffLines(oldText, newText)
}
