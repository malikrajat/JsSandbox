import { useCallback, useEffect, useRef, useState } from 'react'
import type { LogLevel, RunLocation, RunRequest } from '../../../shared/types'
import type { ConsoleEntry, TimelineEntry } from '../types'
import { newId } from '../lib/storage'
import { redactText } from '../lib/redact'

export type { ConsoleEntry } from '../types'

export type RunnerState = 'idle' | 'running' | 'success' | 'error'

export interface RunMarker extends RunLocation {
  message: string
}

interface BrowserPending {
  token: string
  code: string
  env: Record<string, string>
  showUndefined: boolean
}

interface RunOptions {
  clearOnRun?: boolean
  autoLog?: boolean
  loopProtection?: boolean
  showUndefined?: boolean
  redactValues?: string[]
}

const BROWSER_TIMEOUT_MS = 20_000

export function useRunner() {
  const [entries, setEntries] = useState<ConsoleEntry[]>([])
  const [timeline, setTimeline] = useState<TimelineEntry[]>([])
  const [state, setState] = useState<RunnerState>('idle')
  const [durationMs, setDurationMs] = useState<number | null>(null)
  const [marker, setMarker] = useState<RunMarker | null>(null)
  const [previewToken, setPreviewToken] = useState(() => newId())
  const [hybridHtml, setHybridHtml] = useState('')

  const runIdRef = useRef<string | null>(null)
  const counterRef = useRef(0)
  const timelineCounterRef = useRef(0)
  const clearOnRunRef = useRef(true)
  const autoLogRef = useRef(true)
  const redactRef = useRef<string[]>([])

  const browserSeqRef = useRef(0)
  const browserTokenRef = useRef(previewToken)
  const browserStartedAtRef = useRef(0)
  const browserTimeoutRef = useRef<number | null>(null)
  const browserPendingRef = useRef<BrowserPending | null>(null)

  const append = useCallback(
    (kind: ConsoleEntry['kind'], text: string, title?: string, line?: number) => {
      const id = counterRef.current + 1
      counterRef.current = id
      setEntries((previous) => [
        ...previous,
        {
          id,
          kind,
          text: redactText(text, redactRef.current),
          title: title ? redactText(title, redactRef.current) : title,
          line,
          timestamp: Date.now()
        }
      ])
    },
    []
  )

  const pushTimeline = useCallback(
    (
      line: number | undefined,
      status: 'ok' | 'error',
      durationMs: number,
      text?: string
    ) => {
      if (typeof line !== 'number' || !Number.isFinite(line) || line <= 0) return
      const id = timelineCounterRef.current + 1
      timelineCounterRef.current = id
      setTimeline((previous) => [
        ...previous,
        {
          id,
          line: Math.round(line),
          status,
          durationMs: Math.max(0, Math.round(durationMs)),
          text: text ? redactText(text, redactRef.current) : undefined
        }
      ])
    },
    []
  )

  const clearBrowserTimeout = useCallback(() => {
    if (browserTimeoutRef.current !== null) {
      window.clearTimeout(browserTimeoutRef.current)
      browserTimeoutRef.current = null
    }
  }, [])

  const reloadPreview = useCallback(() => {
    const token = newId()
    browserTokenRef.current = token
    browserPendingRef.current = null
    setPreviewToken(token)
  }, [])

  const stopBrowser = useCallback(
    (reload: boolean) => {
      browserSeqRef.current += 1
      clearBrowserTimeout()
      browserPendingRef.current = null
      runIdRef.current = null
      if (reload) reloadPreview()
    },
    [clearBrowserTimeout, reloadPreview]
  )

  useEffect(() => {
    const unsubscribe = window.jssandbox.onRunEvent((event) => {
      if (event.kind === 'started') {
        runIdRef.current = event.runId
        if (clearOnRunRef.current) {
          setEntries([])
          setTimeline([])
        }
        setState('running')
        setDurationMs(null)
        setMarker(null)
        setHybridHtml('')
        return
      }

      if (event.runId !== runIdRef.current) return

      switch (event.kind) {
        case 'console':
          append(
            event.level,
            event.text,
            undefined,
            typeof event.line === 'number' ? event.line : undefined
          )
          break
        case 'clear':
          setEntries([])
          setTimeline([])
          break
        case 'result':
          if (autoLogRef.current) append('result', event.text, undefined, event.line)
          setDurationMs(event.durationMs)
          break
        case 'timeline':
          pushTimeline(event.line, event.status, event.durationMs, event.text)
          break
        case 'dom':
          setHybridHtml(event.html)
          break
        case 'error':
          append('error', event.text, event.title, event.location?.line)
          setState('error')
          setDurationMs(event.durationMs ?? null)
          setMarker(event.location ? { ...event.location, message: event.title } : null)
          break
        case 'done':
          setState((previous) => (previous === 'error' ? 'error' : 'success'))
          setDurationMs(event.durationMs)
          break
        case 'exit':
          if (event.code !== 0) {
            append(
              'error',
              `The runner exited with code ${event.code ?? 'unknown'}.`,
              'Runner stopped'
            )
            setState('error')
          }
          break
      }
    })

    return unsubscribe
  }, [append, pushTimeline])

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      const data = event.data as
        | {
            __jssandbox?: boolean
            type?: string
            token?: string
            level?: LogLevel
            text?: string
            title?: string
            durationMs?: number
            line?: number
            status?: string
            location?: RunLocation
          }
        | null

      if (!data || data.__jssandbox !== true || typeof data.token !== 'string') return

      if (data.type === 'ready') {
        const pending = browserPendingRef.current
        if (!pending || pending.token !== data.token) return
        const source = event.source as Window | null
        if (!source) return
        browserPendingRef.current = null
        source.postMessage(
          {
            __jssandbox: true,
            type: 'run',
            token: pending.token,
            code: pending.code,
            env: pending.env,
            showUndefined: pending.showUndefined
          },
          '*'
        )
        return
      }

      if (data.token !== browserTokenRef.current) return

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
            append(
              level,
              String(data.text ?? ''),
              undefined,
              typeof data.line === 'number' ? data.line : undefined
            )
          }
          break
        }
        case 'clear':
          setEntries([])
          setTimeline([])
          break
        case 'result':
          if (autoLogRef.current) {
            append(
              'result',
              String(data.text ?? ''),
              undefined,
              typeof data.line === 'number' ? data.line : undefined
            )
          }
          break
        case 'timeline':
          pushTimeline(
            typeof data.line === 'number' ? data.line : undefined,
            data.status === 'error' ? 'error' : 'ok',
            Number(data.durationMs) || 0,
            typeof data.text === 'string' ? data.text : undefined
          )
          break
        case 'error':
          append(
            'error',
            String(data.text ?? ''),
            String(data.title ?? 'Runtime error'),
            data.location?.line
          )
          setState('error')
          setMarker(
            data.location
              ? {
                  line: Number(data.location.line) || 1,
                  column: Number(data.location.column) || 1,
                  length: Number(data.location.length) || 1,
                  message: String(data.title ?? 'Runtime error')
                }
              : null
          )
          break
        case 'finished': {
          clearBrowserTimeout()
          const elapsed = Math.max(
            0,
            Math.round(performance.now() - browserStartedAtRef.current)
          )
          setDurationMs(elapsed)
          setState((previous) => (previous === 'error' ? 'error' : 'success'))
          break
        }
      }
    }

    window.addEventListener('message', listener)
    return () => window.removeEventListener('message', listener)
  }, [append, clearBrowserTimeout, pushTimeline])

  useEffect(() => {
    return () => {
      if (browserTimeoutRef.current !== null) {
        window.clearTimeout(browserTimeoutRef.current)
      }
      void window.jssandbox.cancel()
    }
  }, [])

  const runBrowser = useCallback(
    async (request: RunRequest, options?: RunOptions) => {
      stopBrowser(false)
      browserSeqRef.current += 1
      const seq = browserSeqRef.current
      browserStartedAtRef.current = performance.now()

      if (options?.loopProtection === false) {
        clearBrowserTimeout()
      }
      if (options?.clearOnRun !== false) {
        setEntries([])
        setTimeline([])
      }
      setState('running')
      setDurationMs(null)
      setMarker(null)
      setHybridHtml('')

      let compiled
      try {
        compiled = await window.jssandbox.compile({
          code: request.code,
          language: request.language,
          cwd: request.cwd,
          runtime: 'browser'
        })
      } catch (reason) {
        if (seq !== browserSeqRef.current) return
        append(
          'error',
          reason instanceof Error ? reason.message : String(reason),
          'Compile error'
        )
        setState('error')
        setDurationMs(Math.round(performance.now() - browserStartedAtRef.current))
        reloadPreview()
        return
      }

      if (seq !== browserSeqRef.current) return

      if (!compiled.ok || !compiled.code) {
        append(
          'error',
          compiled.error?.text ?? 'The browser bundle could not be compiled.',
          compiled.error?.title ?? 'Compile error'
        )
        setMarker(
          compiled.error?.location
            ? { ...compiled.error.location, message: compiled.error.title }
            : null
        )
        setState('error')
        setDurationMs(Math.round(performance.now() - browserStartedAtRef.current))
        reloadPreview()
        return
      }

      const token = newId()
      browserTokenRef.current = token
      browserPendingRef.current = {
        token,
        code: compiled.code,
        env: request.env ?? {},
        showUndefined: options?.showUndefined === true
      }
      setPreviewToken(token)

      if (options?.loopProtection === false) {
        clearBrowserTimeout()
        return
      }

      browserTimeoutRef.current = window.setTimeout(() => {
        if (seq !== browserSeqRef.current) return
        append(
          'error',
          `The browser snippet was still running after ${
            BROWSER_TIMEOUT_MS / 1000
          } seconds and was replaced.\n\nThis usually means an infinite loop or an unresolved promise.`,
          'Execution timed out'
        )
        setState('error')
        setDurationMs(Math.round(performance.now() - browserStartedAtRef.current))
        browserPendingRef.current = null
        browserSeqRef.current += 1
        reloadPreview()
      }, BROWSER_TIMEOUT_MS)
    },
    [append, reloadPreview, stopBrowser]
  )

  const run = useCallback(
    async (request: RunRequest, options?: RunOptions) => {
      if (!request.code.trim()) return
      clearOnRunRef.current = options?.clearOnRun !== false
      autoLogRef.current = options?.autoLog !== false
      redactRef.current = options?.redactValues ?? []

      if (request.runtime === 'browser') {
        await runBrowser(request, options)
        return
      }

      stopBrowser(false)
      runIdRef.current = null
      setHybridHtml('')
      await window.jssandbox.run(request)
    },
    [runBrowser, stopBrowser]
  )

  const cancel = useCallback(async () => {
    stopBrowser(true)
    runIdRef.current = null
    await window.jssandbox.cancel()
    setHybridHtml('')
    setState('idle')
  }, [stopBrowser])

  const clear = useCallback(() => {
    stopBrowser(true)
    runIdRef.current = null
    void window.jssandbox.cancel()
    setEntries([])
    setTimeline([])
    setHybridHtml('')
    setState('idle')
    setDurationMs(null)
    setMarker(null)
  }, [stopBrowser])

  const removeEntries = useCallback((ids: number[]) => {
    if (ids.length === 0) return
    const set = new Set(ids)
    setEntries((previous) => previous.filter((entry) => !set.has(entry.id)))
  }, [])

  const restoreSnapshot = useCallback(
    (snapshot: {
      entries: ConsoleEntry[]
      timeline: TimelineEntry[]
      state: RunnerState
      durationMs: number | null
      marker: RunMarker | null
    }) => {
      counterRef.current = snapshot.entries.reduce((max, entry) => Math.max(max, entry.id), 0)
      timelineCounterRef.current = snapshot.timeline.reduce(
        (max, entry) => Math.max(max, entry.id),
        0
      )
      setEntries(snapshot.entries)
      setTimeline(snapshot.timeline)
      setState(snapshot.state)
      setDurationMs(snapshot.durationMs)
      setMarker(snapshot.marker)
    },
    []
  )

  const reportError = useCallback(
    (title: string, text: string) => {
      append('error', text, title)
      setState('error')
    },
    [append]
  )

  return {
    entries,
    timeline,
    state,
    durationMs,
    marker,
    previewToken,
    hybridHtml,
    run,
    cancel,
    clear,
    removeEntries,
    restoreSnapshot,
    reportError
  }
}
