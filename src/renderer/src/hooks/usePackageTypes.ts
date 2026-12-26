import { useEffect, useRef, useState } from 'react'
import * as monaco from 'monaco-editor'
import type { TypeBundle, TypeFile } from '../../../shared/types'

interface LoadedFile {
  content: string
  ts: monaco.IDisposable
  js: monaco.IDisposable
}

export interface PackageTypeState {
  packages: string[]
  missing: string[]
  loading: boolean
  error: string | null
  truncated: boolean
  fileCount: number
}

const loadedFiles = new Map<string, LoadedFile>()

function disposeFile(path: string): void {
  const entry = loadedFiles.get(path)
  if (!entry) return
  try {
    entry.ts.dispose()
  } catch {
    // Already removed.
  }
  try {
    entry.js.dispose()
  } catch {
    // Already removed.
  }
  loadedFiles.delete(path)
}

function applyBundle(files: TypeFile[]): void {
  const next = new Set(files.map((file) => file.path))
  for (const path of [...loadedFiles.keys()]) {
    if (!next.has(path)) disposeFile(path)
  }

  for (const file of files) {
    const existing = loadedFiles.get(file.path)
    if (existing && existing.content === file.content) continue
    if (existing) disposeFile(file.path)
    try {
      const ts = monaco.typescript.typescriptDefaults.addExtraLib(file.content, file.path)
      const js = monaco.typescript.javascriptDefaults.addExtraLib(file.content, file.path)
      loadedFiles.set(file.path, { content: file.content, ts, js })
    } catch {
      // A declaration file that Monaco cannot register is skipped; the rest
      // of the bundle is still useful.
    }
  }
}

function clearAll(): void {
  for (const path of [...loadedFiles.keys()]) disposeFile(path)
}

interface UsePackageTypesOptions {
  cwd: string
  code: string
  refreshKey?: number
}

const EMPTY: PackageTypeState = {
  packages: [],
  missing: [],
  loading: false,
  error: null,
  truncated: false,
  fileCount: 0
}

export function usePackageTypes({
  cwd,
  code,
  refreshKey = 0
}: UsePackageTypesOptions): PackageTypeState {
  const [state, setState] = useState<PackageTypeState>(EMPTY)
  const sequenceRef = useRef(0)
  const lastCwdRef = useRef<string | null>(null)

  useEffect(() => {
    const sequence = ++sequenceRef.current

    if (lastCwdRef.current !== cwd) {
      lastCwdRef.current = cwd
      clearAll()
      setState(EMPTY)
    }

    if (!cwd || !code.trim()) {
      clearAll()
      setState(EMPTY)
      return
    }

    setState((previous) => ({ ...previous, loading: true, error: null }))

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const bundle: TypeBundle = await window.jssandbox.loadTypes({ cwd, code })
          if (sequence !== sequenceRef.current) return
          applyBundle(bundle.files)
          setState({
            packages: bundle.packages,
            missing: bundle.missing,
            loading: false,
            error: null,
            truncated: bundle.truncated,
            fileCount: bundle.files.length
          })
        } catch (reason) {
          if (sequence !== sequenceRef.current) return
          clearAll()
          setState({
            packages: [],
            missing: [],
            loading: false,
            error: reason instanceof Error ? reason.message : String(reason),
            truncated: false,
            fileCount: 0
          })
        }
      })()
    }, 500)

    return () => window.clearTimeout(timer)
  }, [cwd, code, refreshKey])

  return state
}
