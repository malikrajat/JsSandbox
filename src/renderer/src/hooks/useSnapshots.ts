import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SnapshotRecord } from '../types'
import { newId, readJson, writeJson } from '../lib/storage'

const SNAPSHOTS_KEY = 'jssandbox:snapshots.v1'
const MAX_SNAPSHOTS = 200

function isLanguage(value: unknown): value is SnapshotRecord['language'] {
  return value === 'javascript' || value === 'typescript' || value === 'jsx' || value === 'tsx'
}

function isRuntime(value: unknown): value is SnapshotRecord['runtime'] {
  return value === 'node' || value === 'browser' || value === 'hybrid'
}

function normalize(value: unknown): SnapshotRecord | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.id !== 'string' || typeof raw.tabId !== 'string' || typeof raw.output !== 'string') {
    return null
  }
  return {
    id: raw.id,
    tabId: raw.tabId,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : 'Snapshot',
    code: typeof raw.code === 'string' ? raw.code : '',
    language: isLanguage(raw.language) ? raw.language : 'javascript',
    runtime: isRuntime(raw.runtime) ? raw.runtime : 'node',
    status: raw.status === 'error' ? 'error' : 'success',
    durationMs: typeof raw.durationMs === 'number' && Number.isFinite(raw.durationMs) ? raw.durationMs : 0,
    output: raw.output,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now()
  }
}

function loadSnapshots(): SnapshotRecord[] {
  const stored = readJson<unknown>(SNAPSHOTS_KEY, [])
  if (!Array.isArray(stored)) return []
  return stored
    .map(normalize)
    .filter((entry): entry is SnapshotRecord => entry !== null)
    .sort((left, right) => right.updatedAt - left.updatedAt)
}

export function useSnapshots() {
  const [snapshots, setSnapshots] = useState<SnapshotRecord[]>(loadSnapshots)

  useEffect(() => {
    writeJson(SNAPSHOTS_KEY, snapshots)
  }, [snapshots])

  /** Saves a snapshot; one snapshot per tab is kept and replaced on update. */
  const save = useCallback((record: Omit<SnapshotRecord, 'id'> & { id?: string }) => {
    setSnapshots((previous) => {
      const existing = previous.find((entry) => entry.tabId === record.tabId)
      const next: SnapshotRecord = {
        ...record,
        id: existing?.id ?? record.id ?? newId(),
        createdAt: existing?.createdAt ?? record.createdAt
      }
      const rest = previous.filter((entry) => entry.tabId !== record.tabId)
      return [next, ...rest]
        .sort((left, right) => right.updatedAt - left.updatedAt)
        .slice(0, MAX_SNAPSHOTS)
    })
  }, [])

  const remove = useCallback((id: string) => {
    setSnapshots((previous) => previous.filter((entry) => entry.id !== id))
  }, [])

  const removeByTab = useCallback((tabId: string) => {
    setSnapshots((previous) => previous.filter((entry) => entry.tabId !== tabId))
  }, [])

  return useMemo(() => ({ snapshots, save, remove, removeByTab }), [snapshots, save, remove, removeByTab])
}
