import { useCallback, useEffect, useState } from 'react'
import type { EnvVar } from '../types'
import { newId, readJson, writeJson } from '../lib/storage'

const ENV_KEY = 'jssandbox:env.v1'

function normalize(value: unknown): EnvVar | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.key !== 'string') return null
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newId(),
    key: raw.key.slice(0, 200),
    value: typeof raw.value === 'string' ? raw.value.slice(0, 16_384) : '',
    enabled: raw.enabled !== false,
    secret: raw.secret === true
  }
}

function loadEnvVars(): EnvVar[] {
  const stored = readJson<unknown>(ENV_KEY, [])
  if (!Array.isArray(stored)) return []
  return stored.map(normalize).filter((value): value is EnvVar => value !== null)
}

export function useEnvVars() {
  const [envVars, setEnvVars] = useState<EnvVar[]>(loadEnvVars)

  useEffect(() => {
    writeJson(ENV_KEY, envVars)
  }, [envVars])

  const add = useCallback(() => {
    setEnvVars((previous) => [
      ...previous,
      { id: newId(), key: '', value: '', enabled: true }
    ])
  }, [])

  const update = useCallback((id: string, patch: Partial<EnvVar>) => {
    setEnvVars((previous) =>
      previous.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry))
    )
  }, [])

  const remove = useCallback((id: string) => {
    setEnvVars((previous) => previous.filter((entry) => entry.id !== id))
  }, [])

  return { envVars, add, update, remove }
}
