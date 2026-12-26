import { useCallback, useEffect, useRef, useState } from 'react'
import type { PackageEvent, PackageInfo } from '../../../shared/types'
import { PackageIcon, PlusIcon, TrashIcon } from './icons'
import { newId } from '../lib/storage'
import { DEFAULT_NPMRC } from '../types'

interface PackagesPanelProps {
  cwd: string
  npmPath: string
  npmrc: string
  missingTypes: string[]
  online?: boolean
  onNpmPathChange: (value: string) => void
  onNpmrcChange: (value: string) => void
  onPackagesChanged?: (packages: PackageInfo[]) => void
}

const MAX_LOG = 120_000

function typePackageSpecifier(name: string): string {
  return name.startsWith('@')
    ? `@types/${name.slice(1).replace('/', '__')}`
    : `@types/${name}`
}

export function PackagesPanel({
  cwd,
  npmPath,
  npmrc,
  missingTypes,
  online = true,
  onNpmPathChange,
  onNpmrcChange,
  onPackagesChanged
}: PackagesPanelProps) {
  const [packages, setPackages] = useState<PackageInfo[]>([])
  const [loading, setLoading] = useState(false)
  const [spec, setSpec] = useState('')
  const [allowScripts, setAllowScripts] = useState(false)
  const [busy, setBusy] = useState(false)
  const [log, setLog] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [npmrcDraft, setNpmrcDraft] = useState(npmrc)
  const [npmrcSaved, setNpmrcSaved] = useState(false)

  useEffect(() => {
    setNpmrcDraft(npmrc)
  }, [npmrc])

  const jobIdRef = useRef<string | null>(null)
  const logRef = useRef<HTMLPreElement>(null)

  const refresh = useCallback(async () => {
    if (!cwd) return
    setLoading(true)
    try {
      setPackages(await window.jssandbox.listPackages(cwd))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setLoading(false)
      setLoaded(true)
    }
  }, [cwd])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const unsubscribe = window.jssandbox.onPackageEvent((event: PackageEvent) => {
      if (event.jobId !== jobIdRef.current) return
      if (event.kind === 'started') {
        setBusy(true)
        setError(null)
        setLog('')
        return
      }
      if (event.kind === 'output') {
        setLog((previous) => (previous + event.text).slice(-MAX_LOG))
        return
      }
      if (event.kind === 'done') {
        setBusy(false)
        jobIdRef.current = null
        setPackages(event.packages)
        onPackagesChanged?.(event.packages)
        if (event.ok) {
          setSpec('')
          setError(null)
        } else {
          setError(event.error ?? 'The npm operation failed.')
        }
      }
    })
    return unsubscribe
  }, [onPackagesChanged])

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [log])

  const start = async (action: 'install' | 'uninstall', value: string) => {
    if (!cwd) return
    if (!value.trim()) {
      setError('Enter a package name first.')
      return
    }
    setError(null)
    setBusy(true)
    setLog('')
    const jobId = newId()
    jobIdRef.current = jobId
    try {
      const response = await window.jssandbox.startPackageOperation({
        jobId,
        cwd,
        action,
        spec: value.trim(),
        allowScripts: action === 'install' ? allowScripts : false,
        npmPath: npmPath.trim() || undefined,
        npmrc
      })
      if (response.jobId !== jobId) jobIdRef.current = response.jobId
    } catch (reason) {
      jobIdRef.current = null
      setBusy(false)
      setError(reason instanceof Error ? reason.message : String(reason))
    }
  }

  const cancel = () => {
    if (jobIdRef.current) void window.jssandbox.cancelPackageOperation(jobIdRef.current)
  }

  return (
    <div className="settings-section packages-panel">
      <div className="settings-section-head">
        <div>
          <h3>Workspace packages</h3>
          <p>
            Installed with npm in the current working directory. Imports resolve on the next
            run.
          </p>
        </div>
        <button
          type="button"
          className="ghost-button small"
          onClick={() => void refresh()}
          disabled={loading || busy}
        >
          Refresh
        </button>
      </div>

      {!online && (
        <div className="npm-offline-note" role="note">
          You are offline. Installing and uninstalling packages needs an internet connection
          (a reachable local registry/cache may still work). Installed packages and snippets
          keep working offline.
        </div>
      )}

      <div className="npmrc-card">
        <div className="npmrc-head">
          <div>
            <h4>
              .npmrc
              <span
                className="help-dot"
                title="Used for npm installs in this app. Supports registry, strict-ssl, auth tokens and other npm configuration."
              >
                ?
              </span>
            </h4>
            <p>Controls registry and npm options used by the in-app package manager.</p>
          </div>
          <div className="npmrc-actions">
            <button
              type="button"
              className="ghost-button small"
              onClick={() => {
                setNpmrcDraft(DEFAULT_NPMRC)
                onNpmrcChange(DEFAULT_NPMRC)
                setNpmrcSaved(true)
                window.setTimeout(() => setNpmrcSaved(false), 1_500)
              }}
            >
              Reset
            </button>
            <button
              type="button"
              className="primary-button small"
              onClick={() => {
                onNpmrcChange(npmrcDraft)
                setNpmrcSaved(true)
                window.setTimeout(() => setNpmrcSaved(false), 1_500)
              }}
            >
              {npmrcSaved ? 'Saved' : 'Save'}
            </button>
          </div>
        </div>
        <textarea
          className="text-area mono npmrc-editor"
          value={npmrcDraft}
          onChange={(event) => setNpmrcDraft(event.target.value)}
          spellCheck={false}
          rows={7}
        />
      </div>

      <div className="workspace-path" title={cwd}>
        {cwd || 'No working directory selected'}
      </div>

      {missingTypes.length > 0 && (
        <div className="missing-types">
          <div className="missing-types-head">
            <strong>Missing type declarations</strong>
            <span>
              These imports were found, but no .d.ts files were available. Install the matching
              types package to enable package autocomplete and type checking.
            </span>
          </div>
          {missingTypes.map((name) => (
            <div className="missing-type-row" key={name}>
              <code>{name}</code>
              <div className="missing-type-actions">
                <button
                  type="button"
                  className="ghost-button tiny"
                  onClick={() => void start('install', name)}
                  disabled={busy || !cwd}
                >
                  Install {name}
                </button>
                <button
                  type="button"
                  className="ghost-button tiny"
                  onClick={() => void start('install', typePackageSpecifier(name))}
                  disabled={busy || !cwd}
                >
                  Install {typePackageSpecifier(name)}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="package-list">
        {!loaded && loading ? (
          <div className="package-empty">Reading package.json…</div>
        ) : packages.length === 0 ? (
          <div className="package-empty">
            <PackageIcon />
            <span>No packages installed in this workspace yet.</span>
          </div>
        ) : (
          packages.map((entry) => (
            <div className="package-row" key={`${entry.kind}:${entry.name}`}>
              <div className="package-name">
                <span>{entry.name}</span>
                <span className="package-version">{entry.version}</span>
              </div>
              <span className={`package-kind ${entry.kind === 'devDependency' ? 'is-dev' : ''}`}>
                {entry.kind === 'devDependency' ? 'dev' : 'dependency'}
              </span>
              <button
                type="button"
                className="icon-button subtle"
                title={`Uninstall ${entry.name}`}
                onClick={() => void start('uninstall', entry.name)}
                disabled={busy}
              >
                <TrashIcon />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="package-install">
        <div className="package-install-row">          <input
            className="text-input"
            value={spec}
            onChange={(event) => setSpec(event.target.value)}
            placeholder="Package to install, e.g. zod or zod@3"
            disabled={busy}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void start('install', spec)
            }}
          />
          <button
            type="button"
            className="primary-button"
            onClick={() => void start('install', spec)}
            disabled={busy || !cwd}
          >
            <PlusIcon />
            Install
          </button>
          {busy && (
            <button type="button" className="ghost-button small danger" onClick={cancel}>
              Cancel
            </button>
          )}
        </div>

        <label className="check-row">
          <input
            type="checkbox"
            checked={allowScripts}
            onChange={(event) => setAllowScripts(event.target.checked)}
            disabled={busy}
          />
          <span>
            Run install scripts
            <small>
              Postinstall scripts can execute arbitrary code. Leave this off unless the package
              needs it.
            </small>
          </span>
        </label>

        <details className="advanced-packages">
          <summary>Advanced: custom npm path</summary>
          <p>
            Leave empty to detect npm automatically. You can point at a folder containing npm,
            npm.cmd, or npm-cli.js.
          </p>
          <input
            className="text-input mono"
            value={npmPath}
            onChange={(event) => onNpmPathChange(event.target.value)}
            placeholder="C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js"
            disabled={busy}
          />
        </details>
      </div>

      <p className="settings-note">
        Type declarations for imported packages are loaded automatically into the editor after
        you type an import. For packages without bundled types, install the matching
        <code> @types/name </code>
        package to enable richer autocomplete.
      </p>

      {error && <div className="form-error workspace-error">{error}</div>}

      {(busy || log) && (
        <div className="package-log-wrap">
          <div className="package-log-head">
            <span>npm output</span>
            {busy && <span className="inline-spinner">Working…</span>}
          </div>
          <pre className="package-log" ref={logRef}>
            {log || 'Starting npm…'}
          </pre>
        </div>
      )}
    </div>
  )
}
