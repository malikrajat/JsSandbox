import { useEffect, useMemo, useState } from 'react'
import type { RunRecord } from '../types'
import { diffLines, type DiffLine } from '../lib/diff'
import { formatRunAsMarkdown } from '../lib/markdown'
import { pinName, type PinCheckResult } from '../lib/regression'
import { formatMs } from '../lib/lab'
import { Modal } from './Modal'

interface RunsPanelProps {
  open: boolean
  runs: RunRecord[]
  currentCode: string
  onClose: () => void
  onRestore: (run: RunRecord) => void
  onTogglePin: (id: string) => void
  onDelete: (id: string) => void
  onClear: (keepPinned: boolean) => void
  onCopySummary: (text: string) => void
  onCopyMarkdown: (text: string) => void
  onRecheckPins: (pins: RunRecord[]) => Promise<PinCheckResult[]>
}

type ViewMode = 'runs' | 'compare' | 'pins'
const CURRENT = '__current__'

function formatTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString()
  } catch {
    return String(timestamp)
  }
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms)) return '—'
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`
}

function labelForRun(run: RunRecord): string {
  return `${formatTime(run.timestamp)} · ${run.runtime} · ${run.status}`
}

function outputText(run: RunRecord | null, currentCode: string): string {
  if (!run) return ''
  const lines = run.entries.map((entry) => {
    const prefix = entry.kind === 'result' ? '→ ' : entry.kind === 'error' ? '✕ ' : '› '
    return `${prefix}${entry.title ? `${entry.title}: ` : ''}${entry.text}`
  })
  return lines.join('\n') || (currentCode ? '(no output captured)' : '')
}

function DiffColumn({
  side,
  lines,
  emptyLabel
}: {
  side: 'old' | 'new'
  lines: DiffLine[]
  emptyLabel: string
}) {
  const visible = lines.filter((line) =>
    side === 'old' ? line.type !== 'add' : line.type !== 'remove'
  )
  if (visible.length === 0) {
    return <pre className="diff-column diff-empty">{emptyLabel}</pre>
  }
  return (
    <pre className="diff-column">
      {visible.map((line, index) => {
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
      })}
    </pre>
  )
}

export function RunsPanel({
  open,
  runs,
  currentCode,
  onClose,
  onRestore,
  onTogglePin,
  onDelete,
  onClear,
  onCopySummary,
  onCopyMarkdown,
  onRecheckPins
}: RunsPanelProps) {
  const [mode, setMode] = useState<ViewMode>('runs')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [leftId, setLeftId] = useState<string>(CURRENT)
  const [rightId, setRightId] = useState<string>('')
  const [pinResults, setPinResults] = useState<Record<string, PinCheckResult>>({})
  const [pinBusy, setPinBusy] = useState<string | null>(null)

  const pinnedRuns = useMemo(() => runs.filter((run) => run.pinned), [runs])

  useEffect(() => {
    setPinResults((previous) => {
      const next: Record<string, PinCheckResult> = {}
      for (const [id, result] of Object.entries(previous)) {
        if (pinnedRuns.some((run) => run.id === id)) next[id] = result
      }
      return next
    })
  }, [pinnedRuns])

  useEffect(() => {
    if (!open) return
    setSelectedId((current) =>
      current && runs.some((run) => run.id === current) ? current : (runs[0]?.id ?? null)
    )
    setLeftId((current) =>
      current === CURRENT || runs.some((run) => run.id === current) ? current : CURRENT
    )
    setRightId((current) =>
      current && runs.some((run) => run.id === current) ? current : (runs[0]?.id ?? '')
    )
  }, [open, runs])

  const selected = runs.find((run) => run.id === selectedId) ?? null
  const leftRun = leftId === CURRENT ? null : (runs.find((run) => run.id === leftId) ?? null)
  const rightRun = runs.find((run) => run.id === rightId) ?? null
  const leftCode = leftId === CURRENT ? currentCode : (leftRun?.code ?? '')
  const rightCode = rightRun?.code ?? ''
  const leftOutput = leftId === CURRENT ? '' : outputText(leftRun, currentCode)
  const rightOutput = outputText(rightRun, currentCode)

  const codeDiff = useMemo(() => diffLines(leftCode, rightCode), [leftCode, rightCode])
  const outputDiff = useMemo(() => diffLines(leftOutput, rightOutput), [leftOutput, rightOutput])

  const summary = useMemo(() => {
    const addedCode = codeDiff.filter((line) => line.type === 'add').length
    const removedCode = codeDiff.filter((line) => line.type === 'remove').length
    const addedOutput = outputDiff.filter((line) => line.type === 'add').length
    const removedOutput = outputDiff.filter((line) => line.type === 'remove').length
    const leftDuration = leftId === CURRENT ? null : (leftRun?.durationMs ?? null)
    const rightDuration = rightRun?.durationMs ?? null
    const delta =
      leftDuration !== null && rightDuration !== null ? rightDuration - leftDuration : null
    const lines = [
      `Code: +${addedCode} / -${removedCode}`,
      `Output: +${addedOutput} / -${removedOutput}`,
      delta === null
        ? 'Timing: n/a'
        : `Timing delta: ${delta >= 0 ? '+' : ''}${formatDuration(Math.abs(delta))}`
    ]
    return lines.join('\n')
  }, [codeDiff, leftId, leftRun, outputDiff, rightId, rightRun])

  const runRecheck = async (targets: RunRecord[]) => {
    if (targets.length === 0 || pinBusy) return
    setPinBusy(targets.length === 1 ? targets[0].id : 'all')
    try {
      const results = await onRecheckPins(targets)
      setPinResults((previous) => {
        const next = { ...previous }
        for (const result of results) next[result.runId] = result
        return next
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setPinResults((previous) => {
        const next = { ...previous }
        for (const pin of targets) {
          next[pin.id] = {
            runId: pin.id,
            pass: false,
            expected: '',
            actual: '',
            expectedStatus: pin.status,
            actualStatus: 'skipped',
            durationMs: 0,
            error: message,
            skipped: true
          }
        }
        return next
      })
    } finally {
      setPinBusy(null)
    }
  }

  if (!open) return null

  return (
    <Modal
      title="Run history"
      subtitle="Time Machine: review, restore, pin and compare previous runs."
      className="modal-runs"
      onClose={onClose}
      footer={
        <div className="runs-footer">
          <button
            type="button"
            className="ghost-button small"
            onClick={() => onClear(true)}
            disabled={runs.length === 0}
          >
            Clear unpinned
          </button>
          <button
            type="button"
            className="ghost-button small"
            onClick={() => onClear(false)}
            disabled={runs.length === 0}
          >
            Clear all
          </button>
          <button type="button" className="primary-button small" onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      <div className="runs-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'runs'}
          className={`runs-tab ${mode === 'runs' ? 'is-active' : ''}`}
          onClick={() => setMode('runs')}
        >
          Runs
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'compare'}
          className={`runs-tab ${mode === 'compare' ? 'is-active' : ''}`}
          onClick={() => setMode('compare')}
          disabled={runs.length === 0}
        >
          Run diff
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'pins'}
          className={`runs-tab ${mode === 'pins' ? 'is-active' : ''}`}
          onClick={() => setMode('pins')}
        >
          Regression pins{pinnedRuns.length > 0 ? ` (${pinnedRuns.length})` : ''}
        </button>
      </div>

      {mode === 'runs' ? (
        <div className="runs-layout">
          <div className="runs-list">
            {runs.length === 0 ? (
              <div className="runs-empty">
                No runs captured yet. Run a snippet to start the Time Machine.
              </div>
            ) : (
              runs.map((run) => (
                <button
                  key={run.id}
                  type="button"
                  className={`run-row ${run.id === selectedId ? 'is-active' : ''}`}
                  onClick={() => setSelectedId(run.id)}
                >
                  <span className={`run-status is-${run.status}`}>
                    {run.status === 'success' ? '✓' : '✕'}
                  </span>
                  <span className="run-row-main">
                    <strong>{formatTime(run.timestamp)}</strong>
                    <span>
                      {run.runtime} · {formatDuration(run.durationMs)}
                    </span>
                  </span>
                  {run.pinned && <span className="run-pin">★</span>}
                </button>
              ))
            )}
          </div>
          <div className="runs-detail">
            {selected ? (
              <>
                <div className="runs-detail-head">
                  <div>
                    <strong>{labelForRun(selected)}</strong>
                    <span>{selected.cwd || 'No workspace recorded'}</span>
                  </div>
                  <div className="runs-detail-actions">
                    <button
                      type="button"
                      className="primary-button small"
                      onClick={() => onRestore(selected)}
                    >
                      Restore code
                    </button>
                    <button
                      type="button"
                      className="ghost-button small"
                      onClick={() =>
                        onCopyMarkdown(
                          formatRunAsMarkdown({
                            name: `Run ${formatTime(selected.timestamp)}`,
                            code: selected.code,
                            language: selected.language,
                            runtime: selected.runtime,
                            status: selected.status,
                            durationMs: selected.durationMs,
                            timestamp: selected.timestamp,
                            cwd: selected.cwd,
                            envKeys: selected.envKeys,
                            entries: selected.entries,
                            timeline: selected.timeline,
                            tests: selected.tests,
                            benches: selected.benches,
                            includeTimeline: true
                          })
                        )
                      }
                      title="Copy this run as a paste-ready Markdown block"
                    >
                      Copy as Markdown
                    </button>
                    <button
                      type="button"
                      className="ghost-button small"
                      onClick={() => onTogglePin(selected.id)}
                      title={
                        selected.pinned
                          ? 'Unpin this run'
                          : 'Pin this run as a regression check (code + expected output)'
                      }
                    >
                      {selected.pinned ? 'Unpin' : 'Pin'}
                    </button>
                    <button
                      type="button"
                      className="ghost-button small danger"
                      onClick={() => onDelete(selected.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
                <div className="runs-meta">
                  <span>{selected.language}</span>
                  <span>{selected.envKeys.length} env key(s)</span>
                  <span>{selected.entries.length} output line(s)</span>
                  <span>{selected.timeline.length} timeline row(s)</span>
                </div>
                <div className="runs-detail-grid">
                  <div>
                    <span className="update-section-label">Code</span>
                    <pre className="runs-code">{selected.code}</pre>
                  </div>
                  <div>
                    <span className="update-section-label">Output</span>
                    <pre className="runs-code">
                      {selected.entries.length === 0
                        ? '(no console output)'
                        : selected.entries
                            .map((entry) =>
                              entry.title ? `${entry.title}: ${entry.text}` : entry.text
                            )
                            .join('\n')}
                    </pre>
                  </div>
                </div>
              </>
            ) : (
              <div className="runs-empty">Select a run to inspect its output.</div>
            )}
          </div>
        </div>
      ) : mode === 'compare' ? (
        <div className="runs-compare">
          <div className="runs-compare-pickers">
            <label className="field">
              <span>Left side</span>
              <select
                className="text-input"
                value={leftId}
                onChange={(event) => setLeftId(event.target.value)}
              >
                <option value={CURRENT}>Current editor</option>
                {runs.map((run) => (
                  <option key={run.id} value={run.id}>
                    {labelForRun(run)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Right side</span>
              <select
                className="text-input"
                value={rightId}
                onChange={(event) => setRightId(event.target.value)}
              >
                {runs.length === 0 && <option value="">No runs</option>}
                {runs.map((run) => (
                  <option key={run.id} value={run.id}>
                    {labelForRun(run)}
                  </option>
                ))}
              </select>
            </label>
            <div className="runs-compare-summary">
              <pre>{summary}</pre>
              <button
                type="button"
                className="ghost-button small"
                onClick={() => onCopySummary(`Run diff\n${summary}`)}
              >
                Copy summary
              </button>
            </div>
          </div>
          <div className="runs-diff-section">
            <span className="update-section-label">Code diff</span>
            <div className="diff-grid">
              <DiffColumn side="old" lines={codeDiff} emptyLabel="(empty)" />
              <DiffColumn side="new" lines={codeDiff} emptyLabel="(empty)" />
            </div>
          </div>
          <div className="runs-diff-section">
            <span className="update-section-label">Output diff</span>
            <div className="diff-grid">
              <DiffColumn side="old" lines={outputDiff} emptyLabel="(empty)" />
              <DiffColumn side="new" lines={outputDiff} emptyLabel="(empty)" />
            </div>
          </div>
        </div>
      ) : (
        <div className="pins-view">
          <div className="pins-head">
            <div>
              <span className="update-section-label">Pinned input/output pairs</span>
              <p className="settings-note">
                Pin a run from its detail view, then re-check every pin in one click after changing
                dependencies, packages or runtimes. Pins run with the active environment profile.
              </p>
            </div>
            <button
              type="button"
              className="primary-button small"
              onClick={() => void runRecheck(pinnedRuns)}
              disabled={pinnedRuns.length === 0 || pinBusy !== null}
            >
              {pinBusy === 'all' ? 'Re-checking…' : 'Re-check all pins'}
            </button>
          </div>
          {pinnedRuns.length === 0 ? (
            <div className="runs-empty">
              No regression pins yet. Open the Runs tab, select a run and choose Pin to save its
              code and expected output for one-click re-checks.
            </div>
          ) : (
            <div className="pins-list">
              {pinnedRuns.map((pin, index) => {
                const result = pinResults[pin.id]
                const pinDiff =
                  result && !result.pass && !result.skipped
                    ? diffLines(result.expected, result.actual)
                    : []
                return (
                  <article
                    className={`pin-card ${result ? (result.pass ? 'is-pass' : 'is-fail') : ''}`}
                    key={pin.id}
                  >
                    <header className="pin-card-head">
                      <div className="pin-card-title">
                        <strong>{pinName(pin, index)}</strong>
                        <span>
                          {formatTime(pin.timestamp)} · {formatDuration(pin.durationMs)} · expected{' '}
                          {pin.status}
                        </span>
                      </div>
                      <div className="runs-detail-actions">
                        {result && (
                          <span
                            className={`pin-result-badge ${result.skipped ? 'is-skipped' : result.pass ? 'is-pass' : 'is-fail'}`}
                          >
                            {result.skipped
                              ? 'Skipped'
                              : result.pass
                                ? `✓ Pass · ${formatMs(result.durationMs)}`
                                : `✕ Changed · ${formatMs(result.durationMs)}`}
                          </span>
                        )}
                        <button
                          type="button"
                          className="primary-button small"
                          onClick={() => void runRecheck([pin])}
                          disabled={pinBusy !== null}
                        >
                          {pinBusy === pin.id ? 'Checking…' : 'Re-check'}
                        </button>
                        <button
                          type="button"
                          className="ghost-button small"
                          onClick={() => onRestore(pin)}
                        >
                          Restore
                        </button>
                        <button
                          type="button"
                          className="ghost-button small"
                          onClick={() => onTogglePin(pin.id)}
                        >
                          Unpin
                        </button>
                      </div>
                    </header>
                    <div className="pin-card-grid">
                      <div>
                        <span className="update-section-label">Pinned code</span>
                        <pre className="runs-code pin-code">
                          {pin.code.length > 900 ? `${pin.code.slice(0, 900)}\n…` : pin.code}
                        </pre>
                      </div>
                      <div>
                        <span className="update-section-label">Expected output</span>
                        <pre className="runs-code pin-code">
                          {outputText(pin, pin.code) || '(no output)'}
                        </pre>
                      </div>
                    </div>
                    {result && (
                      <div className="pin-result">
                        {result.skipped ? (
                          <pre className="pin-error">
                            {result.error ?? 'This pin could not be re-checked.'}
                          </pre>
                        ) : result.pass ? (
                          <p className="pin-pass-note">
                            Output and status still match the pinned run ({result.actualStatus}).
                          </p>
                        ) : (
                          <>
                            <div className="runs-meta">
                              <span>Expected status: {result.expectedStatus}</span>
                              <span>Actual status: {result.actualStatus}</span>
                              {result.error && <span>{result.error}</span>}
                            </div>
                            <div className="diff-grid">
                              <DiffColumn side="old" lines={pinDiff} emptyLabel="(no output)" />
                              <DiffColumn side="new" lines={pinDiff} emptyLabel="(no output)" />
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
