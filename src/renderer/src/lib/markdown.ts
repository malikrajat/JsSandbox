import type { Language, Runtime } from '../../../shared/types'
import type { ConsoleEntry, TimelineEntry } from '../types'
import type { LabBenchResult, LabTestResult } from '../../../shared/types'
import { formatLabMarkdown, markdownFence } from './lab'

export interface RunMarkdownInput {
  name?: string
  code: string
  language: Language
  runtime: Runtime
  status: 'success' | 'error' | 'idle' | 'running'
  durationMs: number | null
  timestamp?: number
  cwd?: string
  envKeys?: string[]
  entries: ConsoleEntry[]
  timeline?: TimelineEntry[]
  tests?: LabTestResult[]
  benches?: LabBenchResult[]
  includeTimeline?: boolean
}

const LANGUAGE_NAMES: Record<Language, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  jsx: 'JSX',
  tsx: 'TSX'
}

const RUNTIME_NAMES: Record<Runtime, string> = {
  node: 'Node.js',
  browser: 'Browser',
  hybrid: 'Browser & Node.js'
}

export function runOutputLines(entries: ConsoleEntry[]): string {
  return entries
    .map((entry) => {
      const prefix =
        entry.kind === 'result'
          ? '→ '
          : entry.kind === 'error'
            ? '✕ '
            : entry.kind === 'warn'
              ? '▲ '
              : entry.kind === 'info'
                ? 'i '
                : entry.kind === 'debug'
                  ? '· '
                  : entry.kind === 'trace'
                    ? '≡ '
                    : '› '
      return `${prefix}${entry.title ? `${entry.title}: ` : ''}${entry.text}`
    })
    .join('\n')
}

/** Formats a full run (code, output, runtime and timing) as a paste-ready Markdown block. */
export function formatRunAsMarkdown(input: RunMarkdownInput): string {
  const title = input.name?.trim() || 'Run'
  const duration =
    input.durationMs === null || input.durationMs === undefined
      ? 'n/a'
      : `${Math.round(input.durationMs)} ms`
  const meta = [
    `- **Runtime:** ${RUNTIME_NAMES[input.runtime]}`,
    `- **Language:** ${LANGUAGE_NAMES[input.language]}`,
    `- **Status:** ${input.status}`,
    `- **Duration:** ${duration}`
  ]
  if (input.cwd) meta.push(`- **Workspace:** \`${input.cwd}\``)
  if (input.timestamp) meta.push(`- **Recorded:** ${new Date(input.timestamp).toISOString()}`)
  if (input.envKeys && input.envKeys.length > 0) {
    meta.push(`- **Environment keys:** ${input.envKeys.map((key) => `\`${key}\``).join(', ')}`)
  }

  const output = runOutputLines(input.entries) || '(no output)'
  const extension: Record<Language, string> = {
    javascript: 'js',
    typescript: 'ts',
    jsx: 'jsx',
    tsx: 'tsx'
  }
  const sections = [
    `### ${title}`,
    '',
    meta.join('\n'),
    '',
    '#### Code',
    markdownFence(input.code, extension[input.language]),
    '',
    '#### Output',
    markdownFence(output, 'text')
  ]

  if (input.includeTimeline && input.timeline && input.timeline.length > 0) {
    const rows = input.timeline
      .map(
        (row) =>
          `| ${row.line} | ${row.status} | ${Math.round(row.durationMs)} ms | ${(row.text || '')
            .replace(/\|/g, '\\|')
            .replace(/\n/g, ' ')} |`
      )
      .join('\n')
    sections.push(
      '',
      '#### Expression timeline',
      '| Line | Status | Duration | Output |',
      '| ---: | --- | ---: | --- |',
      rows
    )
  }

  if (input.tests && input.tests.length > 0) {
    sections.push('', formatLabMarkdown(input.tests, [], { title }))
  }
  if (input.benches && input.benches.length > 0) {
    sections.push('', formatLabMarkdown([], input.benches, { title }))
  }
  return sections.join('\n').trimEnd()
}
