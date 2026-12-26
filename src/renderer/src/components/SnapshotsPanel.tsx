import { useMemo } from 'react'
import type { SnapshotRecord, Tab } from '../types'
import { diffLines } from '../lib/diff'
import { formatMs } from '../lib/lab'
import { compareSnapshot } from '../lib/snapshot'
import { Modal } from './Modal'

interface SnapshotsPanelProps {
  open: boolean
  snapshots: SnapshotRecord[]
  activeTab: Tab
  currentOutput: string
  hasRun: boolean
  currentStatus: 'success' | 'error'
  currentDurationMs: number | null
  onSave: () => void
  onUpdate: () => void
  onDelete: (id: string) => void
  onRestore: (snapshot: SnapshotRecord) => void
  onClose: () => void
}

function formatTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString()
  } catch {
    return String(timestamp)
  }
}

export function SnapshotsPanel({
  open,
  snapshots,
  activeTab,
  currentOutput,
  hasRun,
  currentStatus,
  currentDurationMs,
  onSave,
  onUpdate,
  onDelete,
  onRestore,
  onClose
}: SnapshotsPanelProps) {
  const activeSnapshot = snapshots.find((entry) => entry.tabId === activeTab.id) ?? null
  const comparison = useMemo(
    () => compareSnapshot(activeSnapshot, currentOutput),
    [activeSnapshot, currentOutput]
  )
  const diff = useMemo(
    () =>
      activeSnapshot && comparison.status === 'changed'
        ? diffLines(comparison.expected, comparison.actual)
        : [],
    [activeSnapshot, comparison]
  )

  if (!open) return null

  const otherSnapshots = snapshots.filter((entry) => entry.tabId !== activeTab.id)
  const status = !activeSnapshot
    ? 'missing'
    : !hasRun
      ? 'pending'
      : comparison.status === 'match'
        ? 'match'
        : 'changed'

  return (
    <Modal
      title="Output snapshots"
      subtitle="Save the expected output for this tab, diff it after every run and update only when the change is intentional."
      className="modal-snapshots"
      onClose={onClose}
      footer={
        <div className="runs-footer">
          <span className="modal-foot-note">
            {snapshots.length} saved snapshot{snapshots.length === 1 ? '' : 's'}
          </span>
          <button type="button" className="primary-button small" onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      <div className="snapshot-head">
        <div>
          <span className="update-section-label">Current tab</span>
          <h3>{activeTab.name}</h3>
          <p className="snapshot-subtitle">
            {activeTab.language} · {activeTab.runtime}
            {activeSnapshot
              ? ` · snapshot saved ${formatTime(activeSnapshot.updatedAt)}`
              : ' · no snapshot yet'}
          </p>
        </div>
        <span className={`snapshot-status is-${status}`}>
          {status === 'missing'
            ? 'No snapshot'
            : status === 'pending'
              ? 'Run to compare'
              : status === 'match'
                ? '✓ Output matches'
                : '△ Output changed'}
        </span>
      </div>

      <div className="snapshot-actions">
        {!hasRun && (
          <span className="snapshot-hint">Run the snippet first, then save its output as the expected snapshot.</span>
        )}
        {!activeSnapshot ? (
          <button
            type="button"
            className="primary-button small"
            onClick={onSave}
            disabled={!hasRun}
          >
            Save output snapshot
          </button>
        ) : (
          <>
            <button
              type="button"
              className="primary-button small"
              onClick={onUpdate}
              disabled={!hasRun || status === 'match'}
              title={
                status === 'match'
                  ? 'The current output already matches the snapshot'
                  : 'Replace the expected output with the current run output'
              }
            >
              Update snapshot
            </button>
            <button
              type="button"
              className="ghost-button small"
              onClick={() => onRestore(activeSnapshot)}
              title="Restore the code that produced this snapshot"
            >
              Restore snapshot code
            </button>
            <button
              type="button"
              className="ghost-button small danger"
              onClick={() => onDelete(activeSnapshot.id)}
            >
              Delete snapshot
            </button>
          </>
        )}
      </div>

      {!hasRun && activeSnapshot && (
        <p className="snapshot-hint">
          The snapshot expects {activeSnapshot.status} · {formatMs(activeSnapshot.durationMs)}. Run the tab to
          compare its output.
        </p>
      )}

      {activeSnapshot && (
        <div className="snapshot-body">
          {status === 'match' && (
            <>
              <div className="runs-meta">
                <span>{activeSnapshot.status}</span>
                <span>{formatMs(activeSnapshot.durationMs)} when saved</span>
                <span>{activeSnapshot.output.split('\n').length} output line(s)</span>
              </div>
              <span className="update-section-label">Expected output (matches current run)</span>
              <pre className="runs-code snapshot-output">{activeSnapshot.output || '(no output)'}</pre>
            </>
          )}
          {(status === 'changed' || status === 'pending') && (
            <>
              <div className="runs-meta">
                <span>Expected: {activeSnapshot.status}</span>
                {hasRun && (
                  <span>
                    Actual: {currentStatus}
                    {currentDurationMs !== null ? ` · ${formatMs(currentDurationMs)}` : ''}
                  </span>
                )}
                {status === 'changed' && (
                  <span>
                    +{comparison.added} / -{comparison.removed} output line(s)
                  </span>
                )}
              </div>
              {status === 'changed' && (
                <div className="snapshot-diff" role="table" aria-label="Snapshot output diff">
                  <div className="snapshot-diff-head" role="row">
                    <span>Expected snapshot</span>
                    <span>Current run</span>
                  </div>
                  <div className="snapshot-diff-cols">
                    <pre className="snapshot-diff-col is-expected">
                      {comparison.expected
                        .split('\n')
                        .map((line, index) => (
                          <div key={`old-${index}`} className="snapshot-diff-line">
                            <span className="snapshot-diff-gutter">
                              {diff.find((entry) => entry.oldLine === index + 1)?.type === 'remove'
                                ? '-'
                                : ' '}
                            </span>
                            {line || ' '}
                          </div>
                        ))}
                    </pre>
                    <pre className="snapshot-diff-col is-actual">
                      {comparison.actual
                        .split('\n')
                        .map((line, index) => (
                          <div key={`new-${index}`} className="snapshot-diff-line">
                            <span className="snapshot-diff-gutter">
                              {diff.find((entry) => entry.newLine === index + 1)?.type === 'add'
                                ? '+'
                                : ' '}
                            </span>
                            {line || ' '}
                          </div>
                        ))}
                    </pre>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {!hasRun && !activeSnapshot && (
        <div className="snapshot-preview">
          <span className="update-section-label">Latest output preview</span>
          <pre className="runs-code">{currentOutput || '(no output yet)'}</pre>
        </div>
      )}

      {otherSnapshots.length > 0 && (
        <div className="snapshot-others">
          <span className="update-section-label">Snapshots from other tabs</span>
          {otherSnapshots.map((snapshot) => (
            <div className="snapshot-other-row" key={snapshot.id}>
              <div>
                <strong>{snapshot.name}</strong>
                <span>
                  {snapshot.runtime} · {snapshot.output.split('\n').length} line(s) · updated{' '}
                  {formatTime(snapshot.updatedAt)}
                </span>
              </div>
              <button
                type="button"
                className="ghost-button tiny danger"
                onClick={() => onDelete(snapshot.id)}
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}
