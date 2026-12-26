import type {
  InspectNode,
  Language,
  RunEvent,
  Runtime
} from '../../../shared/types'
import type { ConsoleEntry, TimelineEntry } from '../types'
import { newId } from './storage'
import { redactEntries, redactText } from './redact'
import { formatRunOutput } from './regression'

export interface IsolatedRunRequest {
  code: string
  language: Language
  cwd: string
  runtime: Runtime
  env?: Record<string, string>
  showUndefined?: boolean
  loopProtection?: boolean
  labLine?: number
  timeoutMs?: number
  redactValues?: string[]
}

export interface IsolatedRunResult {
  runtime: Runtime
  status: 'success' | 'error'
  durationMs: number
  entries: ConsoleEntry[]
  timeline: TimelineEntry[]
  error?: string
  output: string
  compileError?: boolean
}

const BROWSER_TIMEOUT_MS = 20_000
const NODE_TIMEOUT_MS = 30_000

function finishResult(
  runtime: Runtime,
  state: 'success' | 'error',
  startedAt: number,
  durationMs: number | null,
  entries: ConsoleEntry[],
  timeline: TimelineEntry[],
  error: string | undefined,
  redactValues: string[]
): IsolatedRunResult {
  const redactedEntries = redactEntries(entries, redactValues)
  const redactedTimeline = timeline.map((entry) => ({
    ...entry,
    text: entry.text ? redactText(entry.text, redactValues) : entry.text
  }))
  return {
    runtime,
    status: state,
    durationMs:
      durationMs === null ? Math.max(0, Math.round(performance.now() - startedAt)) : durationMs,
    entries: redactedEntries,
    timeline: redactedTimeline,
    error: error ? redactText(error, redactValues) : undefined,
    output: formatRunOutput(redactedEntries)
  }
}

async function runNodeIsolated(request: IsolatedRunRequest): Promise<IsolatedRunResult> {
  const startedAt = performance.now()
  const redactValues = request.redactValues ?? []
  const timeoutMs = request.timeoutMs ?? NODE_TIMEOUT_MS
  const entries: ConsoleEntry[] = []
  const timeline: TimelineEntry[] = []
  let entryId = 0
  let timelineId = 0
  let state: 'success' | 'error' = 'success'
  let durationMs: number | null = null
  let errorText: string | undefined
  let runId: string | null = null
  let settled = false
  const buffered: RunEvent[] = []

  return new Promise<IsolatedRunResult>((resolve) => {
    let timer: number | null = null
    let unsubscribe = () => undefined as void

    const cleanup = () => {
      if (timer !== null) window.clearTimeout(timer)
      unsubscribe()
    }

    const complete = () => {
      if (settled) return
      settled = true
      cleanup()
      resolve(
        finishResult(
          request.runtime,
          state,
          startedAt,
          durationMs,
          entries,
          timeline,
          errorText,
          redactValues
        )
      )
    }

    const append = (
      kind: ConsoleEntry['kind'],
      text: string,
      title: string | undefined,
      line: number | undefined,
      timestamp: number,
      inspect?: InspectNode
    ) => {
      entryId += 1
      entries.push({ id: entryId, kind, text, title, line, timestamp, inspect })
    }

    const handle = (event: RunEvent) => {
      switch (event.kind) {
        case 'console':
          append(event.level, event.text, undefined, event.line, event.timestamp, event.inspect)
          break
        case 'result':
          append('result', event.text, undefined, event.line, Date.now(), event.inspect)
          durationMs = event.durationMs
          break
        case 'timeline':
          if (event.line !== undefined) {
            timelineId += 1
            timeline.push({
              id: timelineId,
              line: event.line,
              status: event.status,
              durationMs: event.durationMs,
              text: event.text || undefined
            })
          }
          break
        case 'clear':
          entries.length = 0
          timeline.length = 0
          break
        case 'error':
          append('error', event.text, event.title, event.location?.line, Date.now())
          state = 'error'
          errorText = event.text
          if (event.durationMs !== undefined) durationMs = event.durationMs
          break
        case 'exit':
          if (event.code !== 0) {
            append(
              'error',
              `The runner exited with code ${event.code ?? 'unknown'}.`,
              'Runner stopped',
              undefined,
              Date.now()
            )
            state = 'error'
            errorText = `Runner exited with code ${event.code ?? 'unknown'}`
          }
          complete()
          break
        case 'done':
          durationMs = event.durationMs
          if (state !== 'error') state = 'success'
          complete()
          break
        default:
          break
      }
    }

    const accept = (event: RunEvent) => {
      if (settled) return
      if (!runId) {
        buffered.push(event)
        return
      }
      if (event.runId !== runId) return
      handle(event)
    }

    unsubscribe = window.jssandbox.onRunEvent(accept)

    timer = window.setTimeout(() => {
      if (settled) return
      void window.jssandbox.cancel().catch(() => undefined)
      state = 'error'
      errorText = `Timed out after ${Math.round(timeoutMs / 1000)} s`
      append('error', errorText, 'Execution timed out', undefined, Date.now())
      complete()
    }, timeoutMs)

    window.jssandbox
      .run({
        code: request.code,
        language: request.language,
        cwd: request.cwd,
        runtime: request.runtime,
        env: request.env ?? {},
        showUndefined: request.showUndefined,
        loopProtection: request.loopProtection,
        labLine: request.labLine
      })
      .then((started) => {
        if (settled) return
        runId = started.runId
        const pending = buffered.splice(0)
        for (const event of pending) {
          if (event.runId === runId) handle(event)
          if (settled) return
        }
      })
      .catch((reason) => {
        if (settled) return
        state = 'error'
        errorText = reason instanceof Error ? reason.message : String(reason)
        append('error', errorText, 'Run failed', undefined, Date.now())
        complete()
      })
  })
}

async function runBrowserIsolated(request: IsolatedRunRequest): Promise<IsolatedRunResult> {
  const startedAt = performance.now()
  const redactValues = request.redactValues ?? []
  const timeoutMs = request.timeoutMs ?? BROWSER_TIMEOUT_MS
  const entries: ConsoleEntry[] = []
  const timeline: TimelineEntry[] = []
  let entryId = 0
  let timelineId = 0
  let state: 'success' | 'error' = 'success'
  let durationMs: number | null = null
  let errorText: string | undefined

  const compiled = await window.jssandbox.compile({
    code: request.code,
    language: request.language,
    cwd: request.cwd,
    runtime: 'browser'
  })
  if (!compiled.ok || !compiled.code) {
    const message = compiled.error?.text ?? 'The browser bundle could not be compiled.'
    const result = finishResult(
      'browser',
      'error',
      startedAt,
      Math.round(performance.now() - startedAt),
      [
        {
          id: 1,
          kind: 'error',
          title: compiled.error?.title ?? 'Compile error',
          text: message,
          line: compiled.error?.location?.line,
          timestamp: Date.now()
        }
      ],
      [],
      message,
      redactValues
    )
    return { ...result, compileError: true }
  }

  return new Promise<IsolatedRunResult>((resolve) => {
    const token = newId()
    let settled = false
    let timer: number | null = null
    const iframe = document.createElement('iframe')
    iframe.title = 'Isolated browser run'
    iframe.setAttribute(
      'sandbox',
      'allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-pointer-lock'
    )
    iframe.setAttribute('aria-hidden', 'true')
    iframe.tabIndex = -1
    iframe.style.position = 'fixed'
    iframe.style.left = '-10000px'
    iframe.style.top = '0'
    iframe.style.width = '1px'
    iframe.style.height = '1px'
    iframe.style.opacity = '0'
    iframe.style.pointerEvents = 'none'
    iframe.src = `./webview.html?token=${token}`

    const cleanup = () => {
      if (timer !== null) window.clearTimeout(timer)
      window.removeEventListener('message', listener)
      iframe.remove()
    }

    const append = (
      kind: ConsoleEntry['kind'],
      text: string,
      title: string | undefined,
      line: number | undefined,
      inspect?: InspectNode
    ) => {
      entryId += 1
      entries.push({ id: entryId, kind, text, title, line, timestamp: Date.now(), inspect })
    }

    const complete = () => {
      if (settled) return
      settled = true
      cleanup()
      resolve(
        finishResult(
          'browser',
          state,
          startedAt,
          durationMs,
          entries,
          timeline,
          errorText,
          redactValues
        )
      )
    }

    const listener = (event: MessageEvent) => {
      const data = event.data as
        | {
            __jssandbox?: boolean
            type?: string
            token?: string
            level?: ConsoleEntry['kind']
            text?: string
            title?: string
            durationMs?: number
            line?: number
            status?: string
            location?: { line?: number; column?: number; length?: number }
            inspect?: InspectNode
          }
        | null
      if (!data || data.__jssandbox !== true || data.token !== token) return

      if (data.type === 'ready') {
        const target = iframe.contentWindow
        target?.postMessage(
          {
            __jssandbox: true,
            type: 'run',
            token,
            code: compiled.code,
            env: request.env ?? {},
            showUndefined: request.showUndefined === true,
            labLine: request.labLine ?? 0
          },
          '*'
        )
        return
      }

      switch (data.type) {
        case 'console': {
          const level = data.level
          if (
            level === 'log' ||
            level === 'info' ||
            level === 'warn' ||
            level === 'error' ||
            level === 'debug' ||
            level === 'trace'
          ) {
            append(level, String(data.text ?? ''), undefined, data.line, data.inspect)
          }
          break
        }
        case 'clear':
          entries.length = 0
          timeline.length = 0
          break
        case 'result':
          append('result', String(data.text ?? ''), undefined, data.line, data.inspect)
          break
        case 'timeline':
          if (typeof data.line === 'number') {
            timelineId += 1
            timeline.push({
              id: timelineId,
              line: data.line,
              status: data.status === 'error' ? 'error' : 'ok',
              durationMs: Number(data.durationMs) || 0,
              text: data.text || undefined
            })
          }
          break
        case 'error':
          append(
            'error',
            String(data.text ?? ''),
            String(data.title ?? 'Runtime error'),
            data.location?.line
          )
          state = 'error'
          errorText = String(data.text ?? 'Runtime error')
          break
        case 'finished':
          durationMs = Math.max(0, Math.round(performance.now() - startedAt))
          if (state !== 'error') state = 'success'
          complete()
          break
        default:
          break
      }
    }

    window.addEventListener('message', listener)
    timer = window.setTimeout(() => {
      if (settled) return
      state = 'error'
      errorText = `Timed out after ${Math.round(timeoutMs / 1000)} s`
      append('error', errorText, 'Execution timed out', undefined)
      complete()
    }, timeoutMs)
    document.body.appendChild(iframe)
  })
}

/** Runs a snippet in isolation, outside the main console/preview state. */
export function runIsolated(request: IsolatedRunRequest): Promise<IsolatedRunResult> {
  return request.runtime === 'browser'
    ? runBrowserIsolated(request)
    : runNodeIsolated(request)
}
