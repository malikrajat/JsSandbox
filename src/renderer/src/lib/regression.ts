import type { RunRecord } from '../types'
import type { Runtime } from '../../../shared/types'

export interface ActualRunSnapshot {
  status: 'success' | 'error'
  durationMs: number
  entries: RunRecord['entries']
  error?: string
}

export interface PinCheckResult {
  runId: string
  pass: boolean
  expected: string
  actual: string
  expectedStatus: 'success' | 'error'
  actualStatus: 'success' | 'error' | 'skipped'
  durationMs: number
  error?: string
  skipped?: boolean
}

export function formatRunOutput(entries: RunRecord['entries']): string {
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

/** Compares a pinned run (expected input/output pair) with a fresh execution. */
export function checkRegressionPin(pin: RunRecord, actual: ActualRunSnapshot): PinCheckResult {
  const expected = formatRunOutput(pin.entries)
  const actualOutput = formatRunOutput(actual.entries)
  const pass = pin.status === actual.status && expected === actualOutput
  return {
    runId: pin.id,
    pass,
    expected,
    actual: actualOutput,
    expectedStatus: pin.status,
    actualStatus: actual.status,
    durationMs: actual.durationMs,
    error: actual.error
  }
}

export function skippedPinCheck(pin: RunRecord, reason: string): PinCheckResult {
  return {
    runId: pin.id,
    pass: false,
    expected: formatRunOutput(pin.entries),
    actual: '',
    expectedStatus: pin.status,
    actualStatus: 'skipped',
    durationMs: 0,
    error: reason,
    skipped: true
  }
}

export function pinName(pin: RunRecord, index: number): string {
  const firstLine = pin.code
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith('//'))
  const label = firstLine ? firstLine.slice(0, 42) : `Pin ${index + 1}`
  return `${label} · ${pin.runtime}`
}

export interface RegressionRuntimeInfo {
  runtime: Runtime
  appVersion?: string
}
