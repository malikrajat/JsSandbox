import type { LabBenchResult, LabTestResult, Language, Runtime } from '../../../shared/types'
import type { ConsoleEntry, TimelineEntry } from '../types'
import { LANGUAGE_LABELS } from '../types'

export interface RunEvidenceInput {
  code: string
  language: Language
  runtime: Runtime
  status: 'idle' | 'running' | 'success' | 'error'
  durationMs?: number | null
  cwd?: string
  entries: ConsoleEntry[]
  timeline: TimelineEntry[]
  marker?: { line: number; column: number; message: string } | null
  tests?: LabTestResult[]
  benches?: LabBenchResult[]
}

const EXTENSIONS: Record<Language, string> = {
  javascript: 'js',
  typescript: 'ts',
  jsx: 'jsx',
  tsx: 'tsx'
}

export function firstRunError(entries: ConsoleEntry[]): string | null {
  const error = entries.find((entry) => entry.kind === 'error')
  if (!error) return null
  return error.title ? `${error.title}: ${error.text}` : error.text
}

export function formatRunEvidence(input: RunEvidenceInput): string {
  const lines: string[] = []
  lines.push(`Status: ${input.status}`)
  lines.push(`Runtime: ${input.runtime}`)
  lines.push(`Language: ${LANGUAGE_LABELS[input.language]}`)
  lines.push(
    `Duration: ${typeof input.durationMs === 'number' ? `${Math.round(input.durationMs)} ms` : 'not recorded'}`
  )
  if (input.cwd) lines.push(`Working directory: ${input.cwd}`)

  lines.push('', '## Code', `\`\`\`${EXTENSIONS[input.language]}`, input.code, '```')

  if (input.entries.length > 0) {
    lines.push('', '## Console output')
    for (const entry of input.entries) {
      const line = entry.line ? ` (line ${entry.line})` : ''
      const title = entry.title ? `${entry.title}: ` : ''
      lines.push(`- [${entry.kind}]${line} ${title}${entry.text}`)
    }
  } else {
    lines.push('', '## Console output', '(no output captured)')
  }

  if (input.timeline.length > 0) {
    lines.push('', '## Expression timeline')
    for (const entry of input.timeline) {
      const text = entry.text ? ` - ${entry.text}` : ''
      lines.push(`- L${entry.line} ${entry.status} ${entry.durationMs} ms${text}`)
    }
  }

  if (input.marker) {
    lines.push(
      '',
      `Marker: line ${input.marker.line}, column ${input.marker.column}: ${input.marker.message}`
    )
  }

  if (input.tests && input.tests.length > 0) {
    lines.push('', '## Tests')
    for (const test of input.tests) {
      const details = test.error
        ? ` - ${test.error}`
        : test.expected !== undefined || test.actual !== undefined
          ? ` - expected ${test.expected ?? '?'}, actual ${test.actual ?? '?'}`
          : ''
      lines.push(`- ${test.status} ${test.name}${details}`)
    }
  }

  if (input.benches && input.benches.length > 0) {
    lines.push('', '## Benchmarks')
    for (const bench of input.benches) {
      lines.push(
        `- ${bench.name}: ${Math.round(bench.opsPerSec)} ops/sec, p50 ${bench.p50Ms} ms, p95 ${bench.p95Ms} ms`
      )
    }
  }

  return lines.join('\n')
}

export function buildExplainRunRequest(input: RunEvidenceInput): {
  prompt: string
  context: string
} {
  return {
    prompt:
      'Explain what happened in this run. Use the captured run evidence below, including the status, output, errors, timeline and timing, not only the code. Summarize what succeeded, what failed, the likely cause and concrete next steps. Keep it concise.',
    context: formatRunEvidence(input)
  }
}

export function buildFixErrorRequest(
  input: RunEvidenceInput,
  errorText?: string
): { prompt: string; context: string } {
  const evidence = formatRunEvidence(input)
  const errorSection = errorText?.trim()
    ? `\n\n## Error to fix\n\`\`\`\n${errorText.trim()}\n\`\`\``
    : ''
  return {
    prompt:
      'Fix the error in this snippet. Return the complete updated file in a single fenced code block without placeholders so it can be applied and rerun to verify the fix.',
    context: `${evidence}${errorSection}`
  }
}
