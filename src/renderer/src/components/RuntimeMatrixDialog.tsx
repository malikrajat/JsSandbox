import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Language, Runtime } from '../../../shared/types'
import type { IsolatedRunResult } from '../lib/headlessRun'
import { runIsolated } from '../lib/headlessRun'
import { diffLines, type DiffLine } from '../lib/diff'
import {
  analyzeCapabilities,
  capabilityWarnings,
  formatRuntimeMatrixMarkdown,
  RUNTIME_MATRIX_LABELS,
  runtimeNotes
} from '../lib/matrix'
import { formatMs } from '../lib/lab'
import { Modal } from './Modal'
import { PlayIcon } from './icons'

const RUNTIMES: Runtime[] = ['node', 'browser', 'hybrid']

interface RuntimeMatrixDialogProps {
  open: boolean
  code: string
  language: Language
  cwd: string
  env: Record<string, string>
  showUndefined: boolean
  loopProtection: boolean
  redactValues: string[]
  onClose: () => void
  onRecordRun: (
    result: IsolatedRunResult,
    context: { code: string; language: Language; cwd: string; envKeys: string[] }
  ) => void
}

function DiffSide({
  side,
  lines,
  label
}: {
  side: 'old' | 'new'
  lines: DiffLine[]
  label: string
}) {
  const visible = lines.filter((line) =>
    side === 'old' ? line.type !== 'add' : line.type !== 'remove'
  )
  return (
    <div className="matrix-diff-side">
      <span className="update-section-label">{label}</span>
      <pre className="diff-column">
        {visible.length === 0 ? (
          <div className="diff-line">
            <span className="diff-number" />
            <span className="diff-prefix"> </span>
            <span className="diff-text">(no output)</span>
          </div>
        ) : (
          visible.map((line, index) => {
            const number = side === 'old' ? line.oldLine : line.newLine
            const changed = side === 'old' ? line.type === 'remove' : line.type === 'add'
            return (
              <div
                key={`${side}-${number ?? index}-${index}`}
                className={`diff-line ${changed ? (side === 'old' ? 'is-removed' : 'is-added') : ''}`}
              >
                <span className="diff-number">{number ?? ''}</span>
                <span className="diff-prefix">{changed ? (side === 'old' ? '-' : '+') : ' '}</span>
                <span className="diff-text">{line.text || ' '}</span>
              </div>
            )
          })
        )}
      </pre>
    </div>
  )
}

export function RuntimeMatrixDialog({
  open,
  code,
  language,
  cwd,
  env,
  showUndefined,
  loopProtection,
  redactValues,
  onClose,
  onRecordRun
}: RuntimeMatrixDialogProps) {
  const [results, setResults] = useState<Partial<Record<Runtime, IsolatedRunResult>>>({})
  const [runningRuntime, setRunningRuntime] = useState<Runtime | null>(null)
  const [runningAll, setRunningAll] = useState(false)
  const [leftRuntime, setLeftRuntime] = useState<Runtime>('node')
  const [rightRuntime, setRightRuntime] = useState<Runtime>('browser')
  const [copied, setCopied] = useState(false)
  const generationRef = useRef(0)

  const propsRef = useRef({
    code,
    language,
    cwd,
    env,
    showUndefined,
    loopProtection,
    redactValues,
    onRecordRun
  })
  propsRef.current = {
    code,
    language,
    cwd,
    env,
    showUndefined,
    loopProtection,
    redactValues,
    onRecordRun
  }

  const startRun = useCallback(async () => {
    const generation = generationRef.current + 1
    generationRef.current = generation
    setResults({})
    setRunningAll(true)
    setCopied(false)
    for (const runtime of RUNTIMES) {
      if (generation !== generationRef.current) return
      setRunningRuntime(runtime)
      const current = propsRef.current
      const result = await runIsolated({
        code: current.code,
        language: current.language,
        cwd: current.cwd,
        runtime,
        env: current.env,
        showUndefined: current.showUndefined,
        loopProtection: current.loopProtection,
        redactValues: current.redactValues
      })
      if (generation !== generationRef.current) return
      setResults((previous) => ({ ...previous, [runtime]: result }))
      current.onRecordRun(result, {
        code: current.code,
        language: current.language,
        cwd: current.cwd,
        envKeys: Object.keys(current.env).sort()
      })
    }
    if (generation === generationRef.current) {
      setRunningRuntime(null)
      setRunningAll(false)
    }
  }, [])

  useEffect(() => {
    if (open) {
      void startRun()
    } else {
      generationRef.current += 1
      setRunningAll(false)
      setRunningRuntime(null)
    }
  }, [open, startRun])

  const warnings = useMemo(() => analyzeCapabilities(code), [code])
  const left = results[leftRuntime]
  const right = results[rightRuntime]
  const diff = useMemo(
    () => diffLines(left?.output ?? '', right?.output ?? ''),
    [left?.output, right?.output]
  )

  if (!open) return null

  const recordText = formatRuntimeMatrixMarkdown({
    code,
    results: RUNTIMES.filter((runtime) => results[runtime]).map((runtime) => ({
      runtime,
      status: results[runtime]!.status,
      durationMs: results[runtime]!.durationMs,
      output: results[runtime]!.output,
      error: results[runtime]!.error
    }))
  })

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(recordText)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard access can be denied.
    }
  }

  return (
    <Modal
      title="Runtime matrix"
      subtitle="Run one snippet in Node.js, Browser and Browser & Node.js, then see exactly what differs."
      className="modal-matrix"
      onClose={onClose}
      footer={
        <div className="runs-footer">
          <button
            type="button"
            className="ghost-button small"
            onClick={() => void copyReport()}
            disabled={runningAll}
          >
            {copied ? 'Copied report' : 'Copy Markdown report'}
          </button>
          <button
            type="button"
            className="primary-button small"
            onClick={() => void startRun()}
            disabled={runningAll}
          >
            <PlayIcon />
            {runningAll ? 'Running matrix…' : 'Run again'}
          </button>
        </div>
      }
    >
      <div className="matrix-capabilities">
        {warnings.length === 0 ? (
          <span className="lab-muted">
            No runtime-specific APIs detected. Run the matrix to compare actual behaviour.
          </span>
        ) : (
          warnings.map((capability) => (
            <span className="matrix-capability" key={capability.id}>
              {capability.label}
            </span>
          ))
        )}
      </div>

      <div className="matrix-grid" aria-live="polite">
        {RUNTIMES.map((runtime) => {
          const result = results[runtime]
          const isRunning = runningRuntime === runtime
          const runtimeWarnings = capabilityWarnings(code, runtime)
          return (
            <section className={`matrix-card ${isRunning ? 'is-running' : ''}`} key={runtime}>
              <header className="matrix-card-head">
                <div>
                  <h3>{RUNTIME_MATRIX_LABELS[runtime]}</h3>
                  <span
                    className={`matrix-status ${result ? `is-${result.status}` : isRunning ? 'is-running' : ''}`}
                  >
                    {result
                      ? result.status === 'success'
                        ? `✓ success · ${formatMs(result.durationMs)}`
                        : `✕ error · ${formatMs(result.durationMs)}`
                      : isRunning
                        ? 'Running…'
                        : 'Queued'}
                  </span>
                </div>
                <span className="matrix-runtime-kind">{runtime}</span>
              </header>
              {runtimeWarnings.map((warning) => (
                <div className="matrix-warning" key={warning}>
                  ▲ {warning}
                </div>
              ))}
              <p className="matrix-note">{runtimeNotes(runtime).join(' ')}</p>
              {result ? (
                <>
                  <pre className="matrix-output">{result.output || '(no output)'}</pre>
                  {result.error && result.error !== result.output && (
                    <pre className="matrix-error">{result.error}</pre>
                  )}
                </>
              ) : (
                <div className="matrix-placeholder">
                  {isRunning
                    ? 'Executing snippet in an isolated runtime…'
                    : 'Waiting for its turn.'}
                </div>
              )}
            </section>
          )
        })}
      </div>

      <div className="matrix-diff">
        <div className="matrix-diff-head">
          <span className="update-section-label">Compare outputs</span>
          <div className="matrix-diff-pickers">
            <select
              className="text-input"
              value={leftRuntime}
              onChange={(event) => setLeftRuntime(event.target.value as Runtime)}
              aria-label="Left matrix runtime"
            >
              {RUNTIMES.map((runtime) => (
                <option key={runtime} value={runtime}>
                  {RUNTIME_MATRIX_LABELS[runtime]}
                </option>
              ))}
            </select>
            <span className="lab-muted">vs</span>
            <select
              className="text-input"
              value={rightRuntime}
              onChange={(event) => setRightRuntime(event.target.value as Runtime)}
              aria-label="Right matrix runtime"
            >
              {RUNTIMES.map((runtime) => (
                <option key={runtime} value={runtime}>
                  {RUNTIME_MATRIX_LABELS[runtime]}
                </option>
              ))}
            </select>
          </div>
        </div>
        {left && right ? (
          <div className="diff-grid">
            <DiffSide side="old" lines={diff} label={RUNTIME_MATRIX_LABELS[leftRuntime]} />
            <DiffSide side="new" lines={diff} label={RUNTIME_MATRIX_LABELS[rightRuntime]} />
          </div>
        ) : (
          <div className="matrix-placeholder">
            {runningAll
              ? 'Outputs will be compared when each runtime finishes.'
              : 'Run the matrix to compare.'}
          </div>
        )}
      </div>
    </Modal>
  )
}
