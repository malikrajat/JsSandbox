import type { SnapshotRecord, RunRecord } from '../types'
import { diffLines } from './diff'
import { formatRunOutput } from './regression'

export type SnapshotComparisonStatus = 'missing' | 'match' | 'changed'

export interface SnapshotComparison {
  status: SnapshotComparisonStatus
  expected: string
  actual: string
  added: number
  removed: number
}

/** Compares a saved output snapshot with the latest run output. */
export function compareSnapshot(
  snapshot: SnapshotRecord | null | undefined,
  actualOutput: string
): SnapshotComparison {
  const expected = snapshot?.output ?? ''
  if (!snapshot) {
    return { status: 'missing', expected, actual: actualOutput, added: 0, removed: 0 }
  }
  if (expected === actualOutput) {
    return { status: 'match', expected, actual: actualOutput, added: 0, removed: 0 }
  }
  const diff = diffLines(expected, actualOutput)
  return {
    status: 'changed',
    expected,
    actual: actualOutput,
    added: diff.filter((line) => line.type === 'add').length,
    removed: diff.filter((line) => line.type === 'remove').length
  }
}

export function snapshotFromRun(input: {
  id: string
  tabId: string
  name: string
  record: Pick<RunRecord, 'code' | 'language' | 'runtime' | 'status' | 'durationMs' | 'entries'>
  previous?: SnapshotRecord
  now?: number
}): SnapshotRecord {
  const now = input.now ?? Date.now()
  return {
    id: input.id,
    tabId: input.tabId,
    name: input.name,
    code: input.record.code,
    language: input.record.language,
    runtime: input.record.runtime,
    status: input.record.status,
    durationMs: input.record.durationMs,
    output: formatRunOutput(input.record.entries),
    createdAt: input.previous?.createdAt ?? now,
    updatedAt: now
  }
}
