import type {
  LabBenchResult,
  LabTestResult,
  Language,
  Runtime
} from '../../../shared/types'

export interface LabDeclaration {
  kind: 'test' | 'bench'
  name: string
  line: number
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Finds the declaration line for a test()/bench() call by name. */
export function findLabLine(
  code: string,
  name: string,
  kind: 'test' | 'bench'
): number | undefined {
  const names = kind === 'test' ? ['test', 'it'] : ['bench']
  const pattern = new RegExp(
    `\\b(?:${names.join('|')})\\s*\\(\\s*(['"\`])${escapeRegExp(name)}\\1`
  )
  const lines = code.split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    if (pattern.test(lines[index])) return index + 1
  }
  return undefined
}

/** Lists test()/bench() declarations in source order. */
export function listLabDeclarations(code: string): LabDeclaration[] {
  const declarations: LabDeclaration[] = []
  const pattern = /\b(test|it|bench)\s*\(\s*(['"`])((?:\\.|(?!\2).)+)\2/g
  const lines = code.split(/\r?\n/)
  lines.forEach((text, index) => {
    let match: RegExpExecArray | null
    pattern.lastIndex = 0
    while ((match = pattern.exec(text))) {
      declarations.push({
        kind: match[1] === 'bench' ? 'bench' : 'test',
        name: match[3].replace(/\\(['"`\\])/g, '$1'),
        line: index + 1
      })
    }
  })
  return declarations
}

/** Returns the declaration at or above the cursor, or null when none exists. */
export function labDeclarationAtCursor(
  code: string,
  cursorLine: number,
  kind?: 'test' | 'bench'
): LabDeclaration | null {
  const declarations = listLabDeclarations(code).filter(
    (entry) => !kind || entry.kind === kind
  )
  const atOrAbove = declarations.filter((entry) => entry.line <= cursorLine)
  if (atOrAbove.length > 0) return atOrAbove[atOrAbove.length - 1]
  return null
}

export function summarizeTests(tests: LabTestResult[]): {
  total: number
  passed: number
  failed: number
  durationMs: number
} {
  return tests.reduce(
    (summary, result) => {
      summary.total += 1
      if (result.status === 'passed') summary.passed += 1
      else summary.failed += 1
      summary.durationMs += result.durationMs || 0
      return summary
    },
    { total: 0, passed: 0, failed: 0, durationMs: 0 }
  )
}

export function formatMs(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (value >= 1000) return `${(value / 1000).toFixed(2)} s`
  if (value >= 10) return `${value.toFixed(1)} ms`
  if (value >= 1) return `${value.toFixed(2)} ms`
  return `${value.toFixed(3)} ms`
}

export function formatOps(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`
  if (value >= 10_000) return `${(value / 1000).toFixed(1)}k`
  if (value >= 100) return Math.round(value).toLocaleString()
  return value.toFixed(1)
}

export function formatBytes(value?: number): string {
  if (value === undefined || !Number.isFinite(value)) return '—'
  if (value < 1024) return `${Math.round(value)} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(2)} MB`
}

export interface BenchDelta {
  name: string
  baseline?: LabBenchResult
  current?: LabBenchResult
  opsDeltaPercent?: number
  p95DeltaPercent?: number
  status: 'improved' | 'regressed' | 'same' | 'new' | 'removed'
}

const SAME_THRESHOLD = 3

/** Compares current benchmark rows with a saved baseline by benchmark name. */
export function compareBenchmarks(
  current: LabBenchResult[],
  baseline: LabBenchResult[]
): BenchDelta[] {
  const names: string[] = []
  for (const entry of [...current, ...baseline]) {
    if (!names.includes(entry.name)) names.push(entry.name)
  }
  return names.map((name) => {
    const currentRow = current.find((entry) => entry.name === name)
    const baselineRow = baseline.find((entry) => entry.name === name)
    if (!currentRow) {
      return { name, baseline: baselineRow, status: 'removed' as const }
    }
    if (!baselineRow) {
      return { name, current: currentRow, status: 'new' as const }
    }
    const opsDeltaPercent =
      baselineRow.opsPerSec > 0
        ? ((currentRow.opsPerSec - baselineRow.opsPerSec) / baselineRow.opsPerSec) * 100
        : undefined
    const p95DeltaPercent =
      baselineRow.p95Ms > 0
        ? ((currentRow.p95Ms - baselineRow.p95Ms) / baselineRow.p95Ms) * 100
        : undefined
    let status: BenchDelta['status'] = 'same'
    if (opsDeltaPercent !== undefined && opsDeltaPercent > SAME_THRESHOLD) status = 'improved'
    else if (opsDeltaPercent !== undefined && opsDeltaPercent < -SAME_THRESHOLD) {
      status = 'regressed'
    }
    return {
      name,
      current: currentRow,
      baseline: baselineRow,
      opsDeltaPercent,
      p95DeltaPercent,
      status
    }
  })
}

function fence(code: string, language: string): string {
  const longest = Math.max(
    2,
    ...Array.from(code.matchAll(/`+/g), (match) => match[0].length)
  )
  const ticks = '`'.repeat(longest + 1)
  return `${ticks}${language}\n${code.replace(/\s+$/, '')}\n${ticks}`
}

export interface LabReportMeta {
  title?: string
  runtime?: Runtime
  language?: Language
  cwd?: string
  timestamp?: number
}

/** Formats test and benchmark results as a paste-ready Markdown report. */
export function formatLabMarkdown(
  tests: LabTestResult[],
  benches: LabBenchResult[],
  meta: LabReportMeta = {}
): string {
  const lines: string[] = []
  const title = meta.title?.trim() || 'Snippet'
  lines.push(`## Lab report: ${title}`, '')
  const info: string[] = []
  if (meta.runtime) info.push(`Runtime: ${meta.runtime}`)
  if (meta.language) info.push(`Language: ${meta.language}`)
  if (meta.timestamp) info.push(`Date: ${new Date(meta.timestamp).toISOString()}`)
  if (meta.cwd) info.push(`Workspace: \`${meta.cwd}\``)
  if (info.length) lines.push(info.map((entry) => `- ${entry}`).join('\n'), '')

  if (tests.length > 0) {
    const summary = summarizeTests(tests)
    lines.push(
      `### Tests — ${summary.passed}/${summary.total} passed${summary.failed ? `, ${summary.failed} failed` : ''}`,
      ''
    )
    for (const test of tests) {
      const prefix = test.status === 'passed' ? '- [x]' : '- [ ]'
      const suite = test.suite ? `${test.suite} › ` : ''
      const line = test.line ? ` (line ${test.line})` : ''
      lines.push(`${prefix} ${suite}${test.name}${line} — ${formatMs(test.durationMs)}`)
      if (test.status === 'failed' && test.error) {
        lines.push(`  - Error: ${test.error.replace(/\n/g, '\n    ')}`)
      }
      if (test.expected !== undefined || test.actual !== undefined) {
        lines.push(`  - Expected: \`${test.expected ?? 'undefined'}\``)
        lines.push(`  - Actual: \`${test.actual ?? 'undefined'}\``)
      }
    }
    lines.push('')
  }

  if (benches.length > 0) {
    lines.push('### Benchmarks', '')
    lines.push('| Benchmark | ops/sec | mean | p50 | p95 | memory | iterations |')
    lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: |')
    for (const bench of benches) {
      lines.push(
        `| ${bench.name.replace(/\|/g, '\\|')} | ${formatOps(bench.opsPerSec)} | ${formatMs(
          bench.meanMs
        )} | ${formatMs(bench.p50Ms)} | ${formatMs(bench.p95Ms)} | ${formatBytes(
          bench.memoryBytes
        )} | ${bench.iterations} |`
      )
    }
    lines.push('')
  }

  if (tests.length === 0 && benches.length === 0) {
    lines.push('_No tests or benchmarks were recorded._', '')
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()
}

export { fence as markdownFence }
