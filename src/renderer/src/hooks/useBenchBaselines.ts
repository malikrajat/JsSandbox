import { useCallback, useEffect, useMemo, useState } from 'react'
import type { LabBenchResult, Runtime } from '../../../shared/types'
import type { BenchBaseline } from '../types'
import { newId, readJson, writeJson } from '../lib/storage'

const BASELINES_KEY = 'jssandbox:bench-baselines.v1'
const MAX_BASELINES = 30

function normalizeResult(value: unknown): LabBenchResult | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.name !== 'string') return null
  const number = (key: string) =>
    typeof raw[key] === 'number' && Number.isFinite(raw[key]) ? (raw[key] as number) : 0
  return {
    kind: 'bench',
    id: typeof raw.id === 'string' ? raw.id : newId(),
    name: raw.name,
    line: typeof raw.line === 'number' ? raw.line : undefined,
    iterations: number('iterations'),
    warmupIterations: number('warmupIterations'),
    totalMs: number('totalMs'),
    opsPerSec: number('opsPerSec'),
    meanMs: number('meanMs'),
    p50Ms: number('p50Ms'),
    p95Ms: number('p95Ms'),
    minMs: number('minMs'),
    maxMs: number('maxMs'),
    memoryBytes: typeof raw.memoryBytes === 'number' ? raw.memoryBytes : undefined,
    error: typeof raw.error === 'string' ? raw.error : undefined
  }
}

function normalize(value: unknown): BenchBaseline | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.id !== 'string' || typeof raw.label !== 'string') return null
  const results = Array.isArray(raw.results)
    ? raw.results.map(normalizeResult).filter((entry): entry is LabBenchResult => entry !== null)
    : []
  return {
    id: raw.id,
    label: raw.label.slice(0, 120),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    runtime:
      raw.runtime === 'browser' || raw.runtime === 'hybrid' ? raw.runtime : 'node',
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : 'unknown',
    nodeVersion: typeof raw.nodeVersion === 'string' ? raw.nodeVersion : 'unknown',
    platform: typeof raw.platform === 'string' ? raw.platform : 'unknown',
    results
  }
}

function load(): BenchBaseline[] {
  const stored = readJson<unknown>(BASELINES_KEY, [])
  if (!Array.isArray(stored)) return []
  return stored
    .map(normalize)
    .filter((entry): entry is BenchBaseline => entry !== null)
    .sort((left, right) => right.createdAt - left.createdAt)
}

export function useBenchBaselines() {
  const [baselines, setBaselines] = useState<BenchBaseline[]>(load)

  useEffect(() => {
    writeJson(BASELINES_KEY, baselines)
  }, [baselines])

  const save = useCallback(
    (input: {
      label: string
      runtime: Runtime
      appVersion?: string
      nodeVersion?: string
      platform?: string
      results: LabBenchResult[]
    }) => {
      const baseline: BenchBaseline = {
        id: newId(),
        label: input.label.trim().slice(0, 120) || 'Baseline',
        createdAt: Date.now(),
        runtime: input.runtime,
        appVersion: input.appVersion ?? 'unknown',
        nodeVersion: input.nodeVersion ?? 'unknown',
        platform: input.platform ?? 'unknown',
        results: input.results
      }
      setBaselines((previous) => [baseline, ...previous].slice(0, MAX_BASELINES))
      return baseline
    },
    []
  )

  const remove = useCallback((id: string) => {
    setBaselines((previous) => previous.filter((entry) => entry.id !== id))
  }, [])

  return useMemo(() => ({ baselines, save, remove }), [baselines, save, remove])
}
