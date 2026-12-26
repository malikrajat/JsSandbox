import type { AppInfo, Language, Runtime } from '../../../shared/types'
import type { EnvProfile } from '../types'
import type { RunnerState } from '../hooks/useRunner'

interface StatusBarProps {
  appInfo: AppInfo | null
  cwd: string
  cursor: { line: number; column: number }
  durationMs: number | null
  state: RunnerState
  runtime: Runtime
  language: Language
  envCount: number
  envProfiles: EnvProfile[]
  activeProfileId: string
  onProfileChange: (id: string) => void
  typePackages: string[]
  typeMissing: string[]
  typeTruncated: boolean
  typeLoading: boolean
  typeError: string | null
  onRuntimeChange: (runtime: Runtime) => void
  onLanguageChange: (language: Language) => void
  onPickDirectory: () => void
  onShowTypes: () => void
}

const STATE_LABEL: Record<RunnerState, string> = {
  idle: 'Ready',
  running: 'Running',
  success: 'Done',
  error: 'Error'
}

export function StatusBar({
  appInfo,
  cwd,
  cursor,
  durationMs,
  state,
  runtime,
  language,
  envCount,
  envProfiles,
  activeProfileId,
  onProfileChange,
  typePackages,
  typeMissing,
  typeTruncated,
  typeLoading,
  typeError,
  onRuntimeChange,
  onLanguageChange,
  onPickDirectory,
  onShowTypes
}: StatusBarProps) {
  const typeTitle = [
    typeError ? `Could not load type declarations: ${typeError}` : '',
    typeLoading ? 'Loading package type declarations…' : '',
    typePackages.length
      ? `Type declarations loaded: ${typePackages.join(', ')}`
      : 'No package type declarations loaded yet',
    typeMissing.length
      ? `No declarations found for: ${typeMissing.join(', ')}. Install the package itself if it is not installed, or install its types package (for example @types/name) for autocomplete.`
      : '',
    typeTruncated ? 'The type bundle was truncated to keep the editor responsive.' : ''
  ]
    .filter(Boolean)
    .join('\n\n')
  const showTypeChip =
    typeLoading ||
    !!typeError ||
    typePackages.length > 0 ||
    typeMissing.length > 0 ||
    typeTruncated

  return (
    <footer className="statusbar">
      <div className="status-left">
        <span className="status-item status-runtime">
          <span className={`status-dot runtime-${runtime}`} />
          <select
            className="runtime-select"
            value={runtime}
            onChange={(event) => onRuntimeChange(event.target.value as Runtime)}
            title="Choose where this tab runs"
            aria-label="Runtime environment"
          >
            <option value="hybrid">Browser &amp; Node.js</option>
            <option value="browser">Browser</option>
            <option value="node">Node.js</option>
          </select>
          <span className="status-version">
            {runtime === 'browser' ? appInfo?.webview : appInfo?.node}
          </span>
        </span>
        {envProfiles.length > 0 && (
          <label
            className="env-chip env-profile-chip"
            title={`Environment profile: ${envProfiles.find((profile) => profile.id === activeProfileId)?.name ?? 'Default'} · ${envCount} enabled variable(s). Switch before the next run.`}
          >
            <select
              className="env-profile-select-inline"
              value={activeProfileId}
              onChange={(event) => onProfileChange(event.target.value)}
              aria-label="Environment profile for runs"
            >
              {envProfiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name || 'Untitled'}
                </option>
              ))}
            </select>
            <span>ENV {envCount}</span>
          </label>
        )}
        {showTypeChip && (
          <button
            type="button"
            className={`types-chip ${typeError ? 'has-error' : ''} ${
              typeMissing.length > 0 ? 'has-missing' : ''
            }`}
            title={typeTitle}
            onClick={onShowTypes}
          >
            {typeError
              ? 'Types error'
              : typeLoading && typePackages.length === 0
                ? 'Types …'
                : `Types ${typePackages.length}`}
            {typeMissing.length > 0 ? ` · ${typeMissing.length} missing` : ''}
          </button>
        )}
        <span className="status-separator" />
        <button
          type="button"
          className="status-cwd"
          onClick={onPickDirectory}
          title={`Working directory: ${cwd}\nClick to change`}
        >
          {cwd || 'Loading workspace…'}
        </button>
      </div>

      <div className="status-right">
        <label className="status-language">
          <select
            className="language-select language-status-select"
            value={language}
            onChange={(event) => onLanguageChange(event.target.value as Language)}
            aria-label="Language"
            title="Language"
          >
            <option value="typescript">TypeScript</option>
            <option value="javascript">JavaScript</option>
            <option value="tsx">TSX</option>
            <option value="jsx">JSX</option>
          </select>
        </label>
        <span className="status-separator" />
        <span className="status-item">
          Ln {cursor.line}, Col {cursor.column}
        </span>
        <span className="status-separator" />
        <span className="status-item status-duration">
          {durationMs === null ? '— ms' : `${durationMs} ms`}
        </span>
        <span className="status-separator" />
        <span className={`state state-${state}`}>
          <span className="state-dot" />
          {STATE_LABEL[state]}
        </span>
      </div>
    </footer>
  )
}
