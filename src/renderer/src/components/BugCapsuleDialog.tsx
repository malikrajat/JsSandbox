import { useEffect, useState } from 'react'
import type { BugCapsule } from '../lib/capsule'
import { Modal } from './Modal'

interface BugCapsuleDialogProps {
  open: boolean
  capsule: Omit<BugCapsule, 'notes'> | null
  onClose: () => void
  onExport: (notes: string) => void
}

export function BugCapsuleDialog({ open, capsule, onClose, onExport }: BugCapsuleDialogProps) {
  const [notes, setNotes] = useState('')

  useEffect(() => {
    if (open) setNotes('')
  }, [open, capsule])

  if (!open || !capsule) return null
  const preview = JSON.stringify({ ...capsule, notes }, null, 2)

  return (
    <Modal
      title="Export bug capsule"
      subtitle="A reproducible snapshot with secrets redacted. Review the exact payload before saving."
      className="modal-capsule"
      onClose={onClose}
      footer={
        <div className="update-prompt-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="primary-button" onClick={() => onExport(notes)}>
            Save capsule
          </button>
        </div>
      }
    >
      <label className="field">
        <span>Reproduction notes</span>
        <textarea
          className="text-input"
          rows={3}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="What should someone try to reproduce?"
        />
      </label>
      <label className="field">
        <span>Redaction preview</span>
        <textarea
          className="text-input mono capsule-preview"
          readOnly
          rows={16}
          value={preview}
          spellCheck={false}
        />
      </label>
      <p className="settings-note">
        Environment values are always replaced with <code>[REDACTED]</code>, and any secret
        environment values are removed from the code and captured output where present. Review
        the preview before sharing it.
      </p>
    </Modal>
  )
}
