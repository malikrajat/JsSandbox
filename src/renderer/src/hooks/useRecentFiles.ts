import { useCallback, useEffect, useState } from 'react'
import { readJson, writeJson } from '../lib/storage'

const RECENT_FILES_KEY = 'jssandbox:recent-files.v1'
const MAX_RECENT_FILES = 20

function loadRecentFiles(): string[] {
  const stored = readJson<unknown>(RECENT_FILES_KEY, [])
  if (!Array.isArray(stored)) return []
  return stored.filter((entry): entry is string => typeof entry === 'string').slice(0, MAX_RECENT_FILES)
}

export function useRecentFiles() {
  const [recentFiles, setRecentFiles] = useState<string[]>(loadRecentFiles)

  useEffect(() => {
    writeJson(RECENT_FILES_KEY, recentFiles)
  }, [recentFiles])

  const addRecentFile = useCallback((path: string) => {
    const trimmed = path.trim()
    if (!trimmed) return
    setRecentFiles((previous) =>
      [trimmed, ...previous.filter((entry) => entry !== trimmed)].slice(0, MAX_RECENT_FILES)
    )
  }, [])

  const removeRecentFile = useCallback((path: string) => {
    setRecentFiles((previous) => previous.filter((entry) => entry !== path))
  }, [])

  return { recentFiles, addRecentFile, removeRecentFile }
}
