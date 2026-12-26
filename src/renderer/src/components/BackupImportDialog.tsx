import type { BackupSummary } from '../lib/backup'
import { Modal } from './Modal'

interface BackupImportDialogProps {
  open: boolean
  fileName: string
  summary: BackupSummary | null
  onClose: () => void
  onConfirm: () => void
}

export function BackupImportDialog({
  open,
  fileName,
  summary,
  onClose,
  onConfirm
}: BackupImportDialogProps) {
  if (!open || !summary) return null
  return (
    <Modal
      title="Import data backup"
      subtitle={`${fileName} · review what will be restored before replacing local data.`}
      className="modal-backup"
      onClose={onClose}
      footer={
        <div className="update-prompt-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="primary-button" onClick={onConfirm}>
            Replace local data &amp; reload
          </button>
        </div>
      }
    >
      <div className="backup-summary">
        <span className="update-section-label">Archive contents</span>
        <ul>
          {summary.labels.map((label) => (
            <li key={label}>{label}</li>
          ))}
        </ul>
      </div>
      <p className="settings-note">
        Importing replaces every <code>jssandbox:</code> entry stored in this app with the archive
        contents, then reloads the window. AI provider API keys in the operating-system keychain
        are not part of the archive and stay unchanged. Export a backup first if you want to keep
        the current data.
      </p>
    </Modal>
  )
}
