import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { formatWithOptions, inspect } from 'node:util'
import type { LogLevel, RunLocation } from '../shared/types'
import { connectRunner, send as sendMessage } from './transport'

type OutMessage =
  | { type: 'console'; level: LogLevel; text: string; timestamp: number; line?: number }
  | { type: 'clear' }
  | { type: 'result'; text: string; durationMs: number; line?: number }
  | {
      type: 'timeline'
      line?: number
      status: 'ok' | 'error'
      durationMs: number
      text: string
    }
  | { type: 'dom'; html: string }
  | {
      type: 'error'
      title: string
      text: string
      durationMs: number
      location?: RunLocation
    }
  | { type: 'finished'; durationMs: number }

const filePath = process.env.JSSANDBOX_FILE
const cwd = process.env.JSSANDBOX_CWD || process.cwd()
const hybrid = process.env.JSSANDBOX_HYBRID === '1'
const showUndefined = process.env.JSSANDBOX_SHOW_UNDEFINED === '1'

process.setSourceMapsEnabled?.(true)

function send(message: OutMessage): void {
  sendMessage(message as unknown as Record<string, unknown>)
}

const MAX_OUTPUT = 200_000

function clip(text: string): string {
  if (text.length <= MAX_OUTPUT) return text
  return `${text.slice(0, MAX_OUTPUT)}\n… (${text.length - MAX_OUTPUT} more characters)`
}

const inspectOptions = {
  depth: 6,
  colors: false,
  compact: 3,
  breakLength: 120,
  maxArrayLength: 200,
  maxStringLength: 20_000
} as const

function formatArgs(args: unknown[]): string {
  if (args.length === 0) return ''
  try {
    return clip(formatWithOptions(inspectOptions, ...(args as [unknown, ...unknown[]])))
  } catch {
    return args.map((value) => safeInspect(value)).join(' ')
  }
}

function safeInspect(value: unknown): string {
  try {
    return clip(inspect(value, inspectOptions))
  } catch {
    return String(value)
  }
}

function normalizeStack(stack: string): string {
  const withoutTempPath = stack.replace(
    /(?:file:\/\/\/)?(?:[A-Za-z]:[\\/]|\/)[^\n]*?[\\/](snippet\.(?:tsx?|jsx?))/g,
    '$1'
  )

  const lines = withoutTempPath.split('\n')
  if (lines.length <= 1) return withoutTempPath

  const frames = lines
    .slice(1)
    .filter(
      (line) =>
        !/node:internal|runner\.js|runner\.cjs/i.test(line)
    )
  const userFrames = frames.filter((line) => /(?:\(|at )snippet\./.test(line))
  const selected = userFrames.length > 0 ? userFrames : frames.slice(0, 4)
  return [lines[0], ...selected].join('\n')
}

function formatError(value: unknown, locationOverride?: RunLocation): string {
  if (value instanceof Error) {
    let text = normalizeStack(value.stack || `${value.name}: ${value.message}`)
    if (locationOverride) {
      text = text.replace(
        /(snippet\.(?:tsx?|jsx?)):\d+:\d+/,
        `$1:${locationOverride.line}:${locationOverride.column}`
      )
    }
    return clip(text)
  }
  return safeInspect(value)
}

function locationFromError(value: unknown): RunLocation | undefined {
  if (!(value instanceof Error) || !value.stack) return undefined
  const match = value.stack.match(/snippet\.(?:tsx?|jsx?):(\d+):(\d+)/)
  if (!match) return undefined
  return { line: Number(match[1]), column: Number(match[2]), length: 1 }
}

function sendError(
  title: string,
  value: unknown,
  durationMs: number,
  locationOverride?: RunLocation
): void {
  send({
    type: 'error',
    title,
    text: formatError(value, locationOverride),
    durationMs,
    location: locationOverride ?? locationFromError(value)
  })
}

let depth = 0
const counters = new Map<string, number>()
const timers = new Map<string, number>()

function prefix(): string {
  return '  '.repeat(depth)
}

function write(level: LogLevel, text: string): void {
  send({
    type: 'console',
    level,
    text: clip(prefix() + text),
    timestamp: Date.now()
  })
}

function tableCell(value: unknown): string {
  if (typeof value === 'string') return `'${value}'`
  return safeInspect(value).replace(/\s+/g, ' ')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function renderTable(header: string[], rows: string[][]): string {
  const widths = header.map((cell, index) =>
    Math.max(cell.length, ...rows.map((row) => (row[index] ?? '').length))
  )
  const border = (left: string, middle: string, right: string) =>
    `${left}${widths.map((width) => '─'.repeat(width + 2)).join(middle)}${right}`
  const renderRow = (cells: string[]) =>
    `│${cells.map((cell, index) => ` ${cell.padEnd(widths[index])} `).join('│')}│`
  return [
    border('┌', '┬', '┐'),
    renderRow(header),
    border('├', '┼', '┤'),
    ...rows.map(renderRow),
    border('└', '┴', '┘')
  ].join('\n')
}

function formatTable(data: unknown, properties?: readonly string[]): string {
  const rows: Array<{ index: string; value: unknown }> = []
  if (Array.isArray(data)) {
    data.forEach((value, index) => rows.push({ index: String(index), value }))
  } else if (data instanceof Map) {
    for (const [key, value] of data.entries()) {
      rows.push({ index: String(key), value })
    }
  } else if (data !== null && typeof data === 'object') {
    for (const [key, value] of Object.entries(data)) {
      rows.push({ index: key, value })
    }
  } else {
    return safeInspect(data)
  }

  if (rows.length === 0) return '(empty)'

  const keys: string[] = []
  for (const row of rows) {
    if (!isRecord(row.value)) continue
    for (const key of Object.keys(row.value)) {
      if (!keys.includes(key)) keys.push(key)
    }
  }

  const columns =
    keys.length > 0
      ? properties && properties.length > 0
        ? [...properties]
        : keys
      : []

  if (columns.length === 0) {
    return renderTable(
      ['(index)', 'Values'],
      rows.map((row) => [row.index, tableCell(row.value)])
    )
  }

  return renderTable(
    ['(index)', ...columns],
    rows.map((row) => [
      row.index,
      ...columns.map((column) =>
        isRecord(row.value) && column in row.value ? tableCell(row.value[column]) : ''
      )
    ])
  )
}

const patchedConsole = {
  log: (...args: unknown[]) => write('log', formatArgs(args)),
  info: (...args: unknown[]) => write('info', formatArgs(args)),
  warn: (...args: unknown[]) => write('warn', formatArgs(args)),
  error: (...args: unknown[]) => write('error', formatArgs(args)),
  debug: (...args: unknown[]) => write('debug', formatArgs(args)),
  trace: (...args: unknown[]) => {
    const trace = new Error('Trace').stack?.split('\n').slice(1).join('\n') ?? ''
    write('trace', [formatArgs(args), trace].filter(Boolean).join('\n'))
  },
  dir: (value: unknown) => write('log', safeInspect(value)),
  table: (value: unknown, properties?: readonly string[]) =>
    write('log', formatTable(value, properties)),
  assert: (condition: unknown, ...args: unknown[]) => {
    if (!condition) {
      write('error', ['Assertion failed:', ...args.map((value) => safeInspect(value))].join(' '))
    }
  },
  count: (label = 'default') => {
    const next = (counters.get(label) ?? 0) + 1
    counters.set(label, next)
    write('log', `${label}: ${next}`)
  },
  countReset: (label = 'default') => {
    counters.delete(label)
  },
  group: (...args: unknown[]) => {
    if (args.length) write('log', formatArgs(args))
    depth += 1
  },
  groupCollapsed: (...args: unknown[]) => {
    if (args.length) write('log', formatArgs(args))
    depth += 1
  },
  groupEnd: () => {
    depth = Math.max(0, depth - 1)
  },
  time: (label = 'default') => {
    timers.set(label, performance.now())
  },
  timeLog: (label = 'default', ...args: unknown[]) => {
    const started = timers.get(label)
    const elapsed = started === undefined ? 0 : performance.now() - started
    write('log', `${label}: ${elapsed.toFixed(3)}ms${args.length ? ` ${formatArgs(args)}` : ''}`)
  },
  timeEnd: (label = 'default') => {
    const started = timers.get(label)
    const elapsed = started === undefined ? 0 : performance.now() - started
    timers.delete(label)
    write('log', `${label}: ${elapsed.toFixed(3)}ms`)
  },
  clear: () => send({ type: 'clear' })
}

globalThis.console = patchedConsole as unknown as Console

process.on('uncaughtException', (error) => {
  sendError('Uncaught exception', error, 0)
})

process.on('unhandledRejection', (reason) => {
  sendError('Unhandled rejection', reason, 0)
})

const MAX_DOM_SNAPSHOT = 500_000

async function setupHybridDom(): Promise<{ emit: () => void } | null> {
  if (!hybrid) return null

  const happyDom = (await import('happy-dom')) as {
    Window: new (options?: Record<string, unknown>) => Record<string, any>
  }

  const window = new happyDom.Window({
    url: 'https://jssandbox.local/'
  })
  const globalScope = globalThis as unknown as Record<string, unknown>

  const define = (name: string, value: unknown) => {
    try {
      Object.defineProperty(globalScope, name, {
        configurable: true,
        writable: true,
        value
      })
    } catch {
      // Some Node globals are read-only; the DOM is still available on window.
    }
  }

  define('window', window)
  define('self', window)
  define('document', window.document)
  define('navigator', window.navigator)
  define('location', window.location)
  define('history', window.history)
  for (const name of [
    'Node',
    'Element',
    'HTMLElement',
    'HTMLDivElement',
    'HTMLSpanElement',
    'HTMLCanvasElement',
    'HTMLInputElement',
    'HTMLButtonElement',
    'HTMLFormElement',
    'HTMLImageElement',
    'HTMLAnchorElement',
    'Document',
    'DocumentFragment',
    'ShadowRoot',
    'Event',
    'CustomEvent',
    'MouseEvent',
    'KeyboardEvent',
    'FocusEvent',
    'InputEvent',
    'PointerEvent',
    'TouchEvent',
    'NodeList',
    'HTMLCollection',
    'DOMParser',
    'XMLSerializer',
    'Image',
    'MutationObserver',
    'ResizeObserver',
    'IntersectionObserver',
    'getComputedStyle',
    'matchMedia',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'getSelection',
    'localStorage',
    'sessionStorage'
  ]) {
    if (window[name] !== undefined) define(name, window[name])
  }

  window.process = process
  window.global = window
  window.Buffer = Buffer
  window.require = globalScope.require
  if (!window.fetch) window.fetch = globalThis.fetch
  define('fetch', globalThis.fetch)

  window.document.body.innerHTML = '<div id="root"></div>'
  let lastSnapshot = ''

  const emit = () => {
    try {
      const html = `<!doctype html>${window.document.documentElement.outerHTML}`
      const clipped = html.length > MAX_DOM_SNAPSHOT ? html.slice(0, MAX_DOM_SNAPSHOT) : html
      if (clipped !== lastSnapshot) {
        lastSnapshot = clipped
        send({ type: 'dom', html: clipped })
      }
    } catch {
      // A partially destroyed DOM is not worth reporting.
    }
  }

  const timer = setInterval(emit, 300)
  timer.unref?.()
  emit()
  return { emit }
}

async function run(): Promise<void> {
  try {
    await connectRunner()
  } catch (error) {
    console.error(
      `The JsSandbox runner could not connect to the application: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
    process.exit(1)
  }

  if (!filePath) {
    sendError('Runner error', new Error('No snippet file was provided to the runner.'), 0)
    send({ type: 'finished', durationMs: 0 })
    return
  }

  const started = performance.now()
  const workspaceRequire = createRequire(pathToFileURL(join(cwd, 'index.js')))
  const globalScope = globalThis as unknown as Record<string, unknown>
  globalScope.require = workspaceRequire
  globalScope.__dirname = cwd
  globalScope.__filename = join(cwd, 'index.js')
  globalScope.__JSSANDBOX_RESULT__ = (line: unknown, value: unknown) => {
    if (value !== undefined || showUndefined) {
      send({
        type: 'result',
        text: safeInspect(value),
        durationMs: performance.now() - started,
        line: typeof line === 'number' && Number.isFinite(line) ? line : undefined
      })
    }
    return value
  }
  globalScope.__JSSANDBOX_MAGIC__ = (line: unknown, value: unknown) => {
    send({
      type: 'console',
      level: 'log',
      text: safeInspect(value),
      timestamp: Date.now(),
      line: typeof line === 'number' && Number.isFinite(line) ? line : undefined
    })
    return value
  }
  globalScope.__JSSANDBOX_TIMELINE__ = (
    line: unknown,
    durationMs: unknown,
    status: unknown,
    text: unknown
  ) => {
    send({
      type: 'timeline',
      line: typeof line === 'number' && Number.isFinite(line) ? line : undefined,
      status: status === 'error' ? 'error' : 'ok',
      durationMs:
        typeof durationMs === 'number' && Number.isFinite(durationMs)
          ? Math.max(0, Math.round(durationMs))
          : 0,
      text: typeof text === 'string' ? clip(text) : ''
    })
  }
  globalScope.__JSSANDBOX_REPORT_ERROR__ = (line: unknown, error: unknown) => {
    const durationMs = performance.now() - started
    const validLine = typeof line === 'number' && Number.isFinite(line) ? line : undefined
    sendError(
      'Runtime error',
      error,
      durationMs,
      validLine ? { line: validLine, column: 1, length: 1 } : undefined
    )
  }

  let hybridDom: { emit: () => void } | null = null

  try {
    hybridDom = await setupHybridDom()
    await import(pathToFileURL(filePath).href)

    const durationMs = performance.now() - started
    send({ type: 'finished', durationMs })
  } catch (error) {
    const durationMs = performance.now() - started
    sendError('Runtime error', error, durationMs)
    send({ type: 'finished', durationMs })
  } finally {
    hybridDom?.emit()
  }
}

void run()
