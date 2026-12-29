import type { BackupSummary } from '../lib/backup'
import { Modal } from './Modal'
import { Toggle } from './Toggle'

interface BackupImportDialogProps {
  open: boolean
  fileName: string
  summary: BackupSummary | null
  includeSensitive: boolean
  onIncludeSensitiveChange: (value: boolean) => void
  onClose: () => void
  onConfirm: () => void
}

const SETTING_LABELS: Record<string, string> = {
  npmPath: 'npm CLI path (a custom script is executed by Node.js on the next package operation)',
  npmrc: '.npmrc registry/auth configuration',
  updateFeed: 'custom update feed URL'
}

export function BackupImportDialog({
  open,
  fileName,
  summary,
  includeSensitive,
  onIncludeSensitiveChange,
  onClose,
  onConfirm
}: BackupImportDialogProps) {
  if (!open || !summary) return null
  const sensitive = summary.sensitive
  const hasSensitive = sensitive.aiConfig || sensitive.settings.length > 0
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
      {hasSensitive && (
        <div className="backup-sensitive">
          <Toggle
            checked={includeSensitive}
            onChange={onIncludeSensitiveChange}
            label="Also restore sensitive settings from this backup"
            description="Off by default: this machine's AI endpoint, npm path/.npmrc and update feed are kept and the archive's values are skipped."
          />
          <ul>
            {sensitive.aiConfig && <li>AI provider endpoint, protocol, model and system prompt</li>}
            {sensitive.settings.map((key) => (
              <li key={key}>{SETTING_LABELS[key] ?? key}</li>
            ))}
          </ul>
          {includeSensitive && (
            <p className="update-warning">
              Sensitive settings from the backup will replace this machine&apos;s values. Your saved
              API keys stay in the operating-system keychain and will be sent to the imported AI
              endpoint on the next AI request.
            </p>
          )}
        </div>
      )}
      <p className="settings-note">
        Importing replaces every non-sensitive <code>jssandbox:</code> entry stored in this app with
        the archive contents, then reloads the window. AI provider API keys in the operating-system
        keychain are not part of the archive and stay unchanged. Export a backup first if you want
        to keep the current data.
      </p>
    </Modal>
  )
}
