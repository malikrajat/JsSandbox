import type { BugCapsule } from '../lib/capsule'
import { LANGUAGE_LABELS, RUNTIME_LABELS } from '../types'
import { Modal } from './Modal'

interface CapsuleImportDialogProps {
  open: boolean
  capsule: BugCapsule | null
  fileName: string
  onClose: () => void
  onOpenOnly: () => void
  onRestore: () => void
  onReplay: () => void
}

export function CapsuleImportDialog({
  open,
  capsule,
  fileName,
  onClose,
  onOpenOnly,
  onRestore,
  onReplay
}: CapsuleImportDialogProps) {
  if (!open || !capsule) return null
  const preview = capsule.code.length > 2_400 ? `${capsule.code.slice(0, 2_400)}\n…` : capsule.code
  const envKeys = Object.keys(capsule.environment)
  const recorded = capsule.run
  const tabs = capsule.tabs?.length ?? 1
  const settingsCount = Object.keys(capsule.settings).length
  const profiles = capsule.environmentProfiles ?? []
  const profileVars = profiles.reduce((total, profile) => total + profile.vars.length, 0)
  const hasSnapshotExtras =
    tabs > 1 ||
    settingsCount > 0 ||
    profiles.length > 0 ||
    Boolean(capsule.environmentVariables?.length)

  return (
    <Modal
      title="Import .jssandbox snapshot"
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
          <button type="button" className="ghost-button" onClick={onRestore}>
            Restore snapshot
          </button>
          <button type="button" className="primary-button" onClick={onReplay}>
            Restore &amp; replay
          </button>
        </div>
      }
    >
      <div className="runs-meta">
        <span>{LANGUAGE_LABELS[capsule.language]}</span>
        <span>{RUNTIME_LABELS[capsule.runtime]}</span>
        <span>
          {tabs} workspace tab{tabs === 1 ? '' : 's'}
        </span>
        <span>{settingsCount} setting(s)</span>
        <span>
          {profiles.length > 0
            ? `${profiles.length} profile(s) · ${profileVars} var(s)`
            : `${envKeys.length} environment key(s)`}
        </span>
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
      {hasSnapshotExtras && (
        <div className="capsule-restore-summary">
          <span className="update-section-label">Restore preview</span>
          <ul>
            {tabs > 1 && (
              <li>Replaces the workspace with {tabs} snapshot tabs and selects the saved tab.</li>
            )}
            {settingsCount > 0 && (
              <li>
                Applies the {settingsCount}-field settings subset (theme, defaults, layout, font
                size and similar).
              </li>
            )}
            {profiles.length > 0 && (
              <li>
                Restores {profiles.length} environment profile(s). Non-secret values and base URLs
                are restored; secret placeholders keep matching local values or import disabled.
              </li>
            )}
            {profiles.length === 0 && (capsule.environmentVariables?.length ?? 0) > 0 && (
              <li>Restores {capsule.environmentVariables?.length} environment variable(s).</li>
            )}
          </ul>
        </div>
      )}
      <div>
        <span className="update-section-label">Snapshot code</span>
        <pre className="runs-code">{preview}</pre>
      </div>
      <p className="settings-note">
        Open tab only adds one tab with the capsule code and recorded output. Restore snapshot
        applies workspace tabs, settings and environment, then shows the recorded output. Restore
        &amp; replay does the same and reruns the active tab. Capsule environment map values are
        always <code>[REDACTED]</code>.
      </p>
    </Modal>
  )
}
