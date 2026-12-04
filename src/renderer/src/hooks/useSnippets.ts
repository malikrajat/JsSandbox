import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Language, Runtime } from '../../../shared/types'
import type { Snippet, Tab } from '../types'
import { newId, readJson, writeJson } from '../lib/storage'

const SNIPPETS_KEY = 'jssandbox:snippets.v1'
const MAX_SNIPPETS = 500

function isLanguage(value: unknown): value is Language {
  return (
    value === 'javascript' || value === 'typescript' || value === 'jsx' || value === 'tsx'
  )
}

function isRuntime(value: unknown): value is Runtime {
  return value === 'node' || value === 'browser' || value === 'hybrid'
}

function normalize(value: unknown): Snippet | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.id !== 'string' || typeof raw.code !== 'string') return null
  return {
    id: raw.id,
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 80)
        : 'Snippet',
    code: raw.code,
    language: isLanguage(raw.language) ? raw.language : 'javascript',
    runtime: isRuntime(raw.runtime) ? raw.runtime : 'node',
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now()
  }
}

function loadSnippets(): Snippet[] {
  const stored = readJson<unknown>(SNIPPETS_KEY, [])
  if (!Array.isArray(stored)) return []
  return stored
    .map(normalize)
    .filter((value): value is Snippet => value !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export function useSnippets() {
  const [snippets, setSnippets] = useState<Snippet[]>(loadSnippets)

  useEffect(() => {
    writeJson(SNIPPETS_KEY, snippets)
  }, [snippets])

  const save = useCallback((name: string, tab: Tab) => {
    const now = Date.now()
    const snippet: Snippet = {
      id: newId(),
      name: name.trim().slice(0, 80) || tab.name,
      code: tab.code,
      language: tab.language,
      runtime: tab.runtime,
      createdAt: now,
      updatedAt: now
    }
    setSnippets((previous) => [snippet, ...previous].slice(0, MAX_SNIPPETS))
  }, [])

  const remove = useCallback((id: string) => {
    setSnippets((previous) => previous.filter((snippet) => snippet.id !== id))
  }, [])

  const sorted = useMemo(
    () => [...snippets].sort((a, b) => b.updatedAt - a.updatedAt),
    [snippets]
  )

  return { snippets: sorted, save, remove }
}
