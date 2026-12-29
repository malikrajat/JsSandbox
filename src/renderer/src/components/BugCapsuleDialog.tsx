import { useEffect, useState } from 'react'
import { selectCapsuleSections, type BugCapsule } from '../lib/capsule'
import { Modal } from './Modal'

interface BugCapsuleDialogProps {
  open: boolean
  capsule: Omit<BugCapsule, 'notes'> | null
  onClose: () => void
  onExport: (capsule: BugCapsule) => void
}

export function BugCapsuleDialog({ open, capsule, onClose, onExport }: BugCapsuleDialogProps) {
  const [notes, setNotes] = useState('')
  const [includeSettings, setIncludeSettings] = useState(true)
  const [includeEnvironment, setIncludeEnvironment] = useState(true)
  const [includeTabs, setIncludeTabs] = useState(true)
  const [includeOutput, setIncludeOutput] = useState(true)

  useEffect(() => {
    if (!open) return
    setNotes('')
    setIncludeSettings(true)
    setIncludeEnvironment(true)
    setIncludeTabs(true)
    setIncludeOutput(true)
  }, [open, capsule])

  if (!open || !capsule) return null
  const selected = selectCapsuleSections(
    { ...capsule, notes },
    {
      settings: includeSettings,
      environment: includeEnvironment,
      tabs: includeTabs,
      output: includeOutput
    }
  )
  const preview = JSON.stringify(selected, null, 2)
  const envKeys = Object.keys(capsule.environment).length
  const tabCount = capsule.tabs?.length ?? 1
  const profileCount = capsule.environmentProfiles?.length ?? 0

  return (
    <Modal
      title="Export .jssandbox snapshot"
      subtitle="A reproducible bug capsule or workspace snapshot with secrets redacted. Review the exact payload before saving."
      className="modal-capsule"
      onClose={onClose}
      footer={
        <div className="update-prompt-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="primary-button" onClick={() => onExport(selected)}>
            Save .jssandbox
          </button>
        </div>
      }
    >
      <label className="field">
        <span>Reproduction notes</span>
        <textarea
          className="text-input"
          rows={2}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="What should someone try to reproduce?"
        />
      </label>
      <div className="capsule-options" role="group" aria-label="Snapshot contents">
        <label className="capsule-option">
          <input
            type="checkbox"
            checked={includeSettings}
            onChange={(event) => setIncludeSettings(event.target.checked)}
          />
          <span>Settings subset</span>
        </label>
        <label className="capsule-option">
          <input
            type="checkbox"
            checked={includeEnvironment}
            onChange={(event) => setIncludeEnvironment(event.target.checked)}
          />
          <span>
            Environment ({profileCount > 0 ? `${profileCount} profiles, ` : ''}
            {envKeys} keys; secrets redacted)
          </span>
        </label>
        <label className="capsule-option">
          <input
            type="checkbox"
            checked={includeTabs}
            onChange={(event) => setIncludeTabs(event.target.checked)}
          />
          <span>Workspace tabs ({tabCount})</span>
        </label>
        <label className="capsule-option">
          <input
            type="checkbox"
            checked={includeOutput}
            onChange={(event) => setIncludeOutput(event.target.checked)}
          />
          <span>Recorded output and timeline</span>
        </label>
      </div>
      <label className="field">
        <span>Redaction preview</span>
        <textarea
          className="text-input mono capsule-preview"
          readOnly
          rows={15}
          value={preview}
          spellCheck={false}
          aria-label="Snapshot payload preview"
        />
      </label>
      <p className="settings-note">
        Values marked Secret are always written as <code>[REDACTED]</code> and removed from code and
        captured output where present. Non-secret environment values and base URLs are included only
        when Environment is checked. Import can restore workspace tabs, settings and the non-secret
        environment values.
      </p>
    </Modal>
  )
}
