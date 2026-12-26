import type { BugCapsule } from '../lib/capsule'
import { LANGUAGE_LABELS, RUNTIME_LABELS } from '../types'
import { Modal } from './Modal'

interface CapsuleImportDialogProps {
  open: boolean
  capsule: BugCapsule | null
  fileName: string
  onClose: () => void
  onOpenOnly: () => void
  onReplay: () => void
}

export function CapsuleImportDialog({
  open,
  capsule,
  fileName,
  onClose,
  onOpenOnly,
  onReplay
}: CapsuleImportDialogProps) {
  if (!open || !capsule) return null
  const preview = capsule.code.length > 2_400 ? `${capsule.code.slice(0, 2_400)}\n…` : capsule.code
  const envKeys = Object.keys(capsule.environment)
  const recorded = capsule.run

  return (
    <Modal
      title="Import bug capsule"
      subtitle={`${fileName} · exported by JsSandbox ${capsule.app.version}`}
      className="modal-capsule"
      onClose={onClose}
      footer={
        <div className="update-prompt-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="ghost-button" onClick={onOpenOnly}>
            Open tab only
          </button>
          <button type="button" className="primary-button" onClick={onReplay}>
            Open &amp; replay run
          </button>
        </div>
      }
    >
      <div className="runs-meta">
        <span>{LANGUAGE_LABELS[capsule.language]}</span>
        <span>{RUNTIME_LABELS[capsule.runtime]}</span>
        <span>{envKeys.length} environment key(s)</span>
        <span>
          {recorded
            ? `recorded ${recorded.status} · ${Math.round(recorded.durationMs)} ms`
            : 'no recorded output'}
        </span>
        <span>{capsule.app.platform}</span>
      </div>
      {capsule.notes.trim() && (
        <div>
          <span className="update-section-label">Reproduction notes</span>
          <p className="settings-note">{capsule.notes}</p>
        </div>
      )}
      <div>
        <span className="update-section-label">Capsule code</span>
        <pre className="runs-code">{preview}</pre>
      </div>
      <p className="settings-note">
        Opening the tab only restores the capsule code and its recorded output (when present).
        Replay runs the capsule again with your current environment variables; redacted
        environment values are not restored automatically.
      </p>
    </Modal>
  )
}
