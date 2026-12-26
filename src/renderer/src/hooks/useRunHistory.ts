import { useCallback, useEffect, useMemo, useState } from 'react'
import type { RunRecord } from '../types'
import { newId, readJson, writeJson } from '../lib/storage'

const RUNS_KEY = 'jssandbox:runs.v1'
const MAX_RECENT_RUNS = 50

function normalizeRun(value: unknown): RunRecord | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (
    typeof raw.id !== 'string' ||
    typeof raw.code !== 'string' ||
    typeof raw.timestamp !== 'number' ||
    (raw.status !== 'success' && raw.status !== 'error')
  ) {
    return null
  }
  return {
    id: raw.id,
    timestamp: raw.timestamp,
    code: raw.code,
    language:
      raw.language === 'typescript' ||
      raw.language === 'jsx' ||
      raw.language === 'tsx'
        ? raw.language
        : 'javascript',
    runtime:
      raw.runtime === 'browser' || raw.runtime === 'hybrid' ? raw.runtime : 'node',
    cwd: typeof raw.cwd === 'string' ? raw.cwd : '',
    envKeys: Array.isArray(raw.envKeys)
      ? raw.envKeys.filter((key): key is string => typeof key === 'string').slice(0, 100)
      : [],
    status: raw.status,
    durationMs:
      typeof raw.durationMs === 'number' && Number.isFinite(raw.durationMs)
        ? Math.max(0, raw.durationMs)
        : 0,
    entries: Array.isArray(raw.entries)
      ? raw.entries
          .filter((entry): entry is RunRecord['entries'][number] => {
            return (
              !!entry &&
              typeof entry === 'object' &&
              typeof (entry as { text?: unknown }).text === 'string'
            )
          })
          .slice(0, 500)
      : [],
    timeline: Array.isArray(raw.timeline)
      ? raw.timeline
          .filter((entry): entry is RunRecord['timeline'][number] => {
            return (
              !!entry &&
              typeof entry === 'object' &&
              typeof (entry as { line?: unknown }).line === 'number'
            )
          })
          .slice(0, 500)
      : [],
    pinned: raw.pinned === true,
    packageHash: typeof raw.packageHash === 'string' ? raw.packageHash : undefined,
    tests: Array.isArray(raw.tests)
      ? raw.tests
          .filter((entry): entry is NonNullable<RunRecord['tests']>[number] => {
            if (!entry || typeof entry !== 'object') return false
            const record = entry as { kind?: unknown; name?: unknown; status?: unknown }
            return (
              record.kind === 'test' &&
              typeof record.name === 'string' &&
              (record.status === 'passed' || record.status === 'failed')
            )
          })
          .slice(0, 500)
      : undefined,
    benches: Array.isArray(raw.benches)
      ? raw.benches
          .filter((entry): entry is NonNullable<RunRecord['benches']>[number] => {
            if (!entry || typeof entry !== 'object') return false
            const record = entry as { kind?: unknown; name?: unknown }
            return record.kind === 'bench' && typeof record.name === 'string'
          })
          .slice(0, 200)
      : undefined
  }
}

function trimRuns(records: RunRecord[]): RunRecord[] {
  const sorted = [...records].sort((left, right) => right.timestamp - left.timestamp)
  const pinned = sorted.filter((record) => record.pinned)
  const recent = sorted.filter((record) => !record.pinned).slice(0, MAX_RECENT_RUNS)
  return [...pinned, ...recent].sort((left, right) => right.timestamp - left.timestamp)
}

function loadRuns(): RunRecord[] {
  const stored = readJson<unknown>(RUNS_KEY, [])
  if (!Array.isArray(stored)) return []
  return trimRuns(
    stored.map(normalizeRun).filter((record): record is RunRecord => record !== null)
  )
}

export function useRunHistory() {
  const [runs, setRuns] = useState<RunRecord[]>(loadRuns)

  useEffect(() => {
    writeJson(RUNS_KEY, runs)
  }, [runs])

  const addRun = useCallback(
    (record: Omit<RunRecord, 'id' | 'timestamp' | 'pinned'>) => {
      const next: RunRecord = {
        ...record,
        id: newId(),
        timestamp: Date.now(),
        pinned: false
      }
      setRuns((previous) => trimRuns([next, ...previous]))
      return next
    },
    []
  )

  const togglePin = useCallback((id: string) => {
    setRuns((previous) =>
      trimRuns(
        previous.map((record) =>
          record.id === id ? { ...record, pinned: !record.pinned } : record
        )
      )
    )
  }, [])

  const removeRun = useCallback((id: string) => {
    setRuns((previous) => previous.filter((record) => record.id !== id))
  }, [])

  const clearRuns = useCallback((keepPinned = true) => {
    setRuns((previous) => (keepPinned ? previous.filter((record) => record.pinned) : []))
  }, [])

  return useMemo(
    () => ({ runs, addRun, togglePin, removeRun, clearRuns }),
    [runs, addRun, togglePin, removeRun, clearRuns]
  )
}
