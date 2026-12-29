import type { Runtime } from '../../../shared/types'

export interface CapabilityUse {
  id: string
  label: string
  warnings: Partial<Record<Runtime, string>>
}

export interface RuntimeMatrixInput {
  code: string
  results: Array<{
    runtime: Runtime
    status: 'success' | 'error'
    durationMs: number
    output: string
    error?: string
  }>
}

const RUNTIME_ORDER: Runtime[] = ['node', 'browser', 'hybrid']

export const RUNTIME_MATRIX_LABELS: Record<Runtime, string> = {
  node: 'Node.js',
  browser: 'Browser',
  hybrid: 'Browser & Node.js'
}

const CAPABILITY_RULES: Array<{
  id: string
  label: string
  pattern: RegExp
  warnings: Partial<Record<Runtime, string>>
}> = [
  {
    id: 'dom',
    label: 'DOM APIs',
    pattern:
      /\b(document|window|HTMLElement|localStorage|sessionStorage|navigator|requestAnimationFrame|getComputedStyle)\b/,
    warnings: {
      node: 'DOM globals such as document/window do not exist in Node.js. Use Browser or Hybrid for DOM code.'
    }
  },
  {
    id: 'node-globals',
    label: 'Node globals',
    pattern: /\b(process|Buffer|__dirname|__filename|global)\b/,
    warnings: {
      browser:
        'Node.js globals (process, Buffer, __dirname) are not fully available in Browser; process.env is a small shim only.'
    }
  },
  {
    id: 'require',
    label: 'require()',
    pattern: /\brequire\s*\(/,
    warnings: {
      browser: 'require() cannot load modules in Browser. Use an ES import instead.'
    }
  },
  {
    id: 'node-builtins',
    label: 'Node built-in modules',
    pattern:
      /(?:from\s+|require\s*\(\s*)['"](?:node:)?(?:fs|path|os|child_process|crypto|http|https|net|stream|zlib|worker_threads|url|util|events|buffer)['"]/,
    warnings: {
      browser:
        'Node.js built-in modules (fs, path, os, crypto, …) cannot be bundled for Browser. Switch to Node.js or Hybrid.'
    }
  },
  {
    id: 'timers',
    label: 'Timers / async',
    pattern: /\b(setTimeout|setInterval|queueMicrotask|Promise|async|await)\b/,
    warnings: {}
  }
]

function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

/** Detects runtime-sensitive APIs used by a snippet and explains their availability. */
export function analyzeCapabilities(code: string): CapabilityUse[] {
  const source = stripComments(code)
  return CAPABILITY_RULES.filter((rule) => rule.pattern.test(source)).map((rule) => ({
    id: rule.id,
    label: rule.label,
    warnings: rule.warnings
  }))
}

export function capabilityWarnings(code: string, runtime: Runtime): string[] {
  return analyzeCapabilities(code)
    .map((capability) => capability.warnings[runtime])
    .filter((warning): warning is string => Boolean(warning))
}

export function runtimeNotes(runtime: Runtime): string[] {
  if (runtime === 'hybrid') {
    return ['DOM APIs run in an emulated happy-dom window; Node.js APIs and packages are real.']
  }
  if (runtime === 'browser') {
    return ['Runs in a sandboxed iframe. Top-level await works; Node.js modules do not.']
  }
  return [
    'Runs in a real Node.js child process with the current working directory and environment.'
  ]
}

export function formatRuntimeMatrixMarkdown(input: RuntimeMatrixInput): string {
  const lines = [
    '### Runtime matrix',
    '',
    '| Runtime | Status | Duration | Warnings |',
    '| --- | --- | ---: | --- |'
  ]
  const warnings = analyzeCapabilities(input.code)
  for (const runtime of RUNTIME_ORDER) {
    const result = input.results.find((entry) => entry.runtime === runtime)
    if (!result) continue
    const messages = warnings
      .map((capability) => capability.warnings[runtime])
      .filter((message): message is string => Boolean(message))
    lines.push(
      `| ${RUNTIME_MATRIX_LABELS[runtime]} | ${result.status} | ${Math.round(
        result.durationMs
      )} ms | ${messages.length ? messages.join(' ').replace(/\|/g, '\\|') : '—'} |`
    )
    lines.push('')
    lines.push(
      `#### ${RUNTIME_MATRIX_LABELS[runtime]} output`,
      '',
      '```text',
      result.output || '(no output)',
      '```',
      ''
    )
  }
  return lines.join('\n').trimEnd()
}
