import { useEffect, useMemo, useState } from 'react'
import type { RunRecord } from '../types'
import { diffLines, type DiffLine } from '../lib/diff'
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
}

type ViewMode = 'runs' | 'compare'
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
  const visible = lines.filter((line) => (side === 'old' ? line.type !== 'add' : line.type !== 'remove'))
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
  onCopySummary
}: RunsPanelProps) {
  const [mode, setMode] = useState<ViewMode>('runs')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [leftId, setLeftId] = useState<string>(CURRENT)
  const [rightId, setRightId] = useState<string>('')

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
                      onClick={() => onTogglePin(selected.id)}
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
      ) : (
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
      )}
    </Modal>
  )
}
