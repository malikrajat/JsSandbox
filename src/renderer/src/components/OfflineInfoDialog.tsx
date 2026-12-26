import { Modal } from './Modal'
import {
  NETWORK_DEPENDENCIES,
  OFFLINE_CAPABILITIES,
  offlineStatusLabel,
  offlineTooltip
} from '../lib/offline'

interface OfflineInfoDialogProps {
  open: boolean
  online: boolean
  onClose: () => void
}

export function OfflineInfoDialog({ open, online, onClose }: OfflineInfoDialogProps) {
  if (!open) return null
  return (
    <Modal
      title="Offline & local-first guarantees"
      subtitle={`You are ${offlineStatusLabel(online).toLowerCase()}. ${offlineTooltip(online)}`}
      className="modal-offline"
      onClose={onClose}
      footer={
        <div className="update-prompt-actions">
          <button type="button" className="primary-button" onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      <div className="offline-grid">
        <section className="offline-card is-local">
          <h4>Available offline</h4>
          <p>These work locally with no account and no connection:</p>
          <ul>
            {OFFLINE_CAPABILITIES.map((entry) => (
              <li key={entry}>{entry}</li>
            ))}
          </ul>
        </section>
        <section className="offline-card is-network">
          <h4>Needs a connection</h4>
          <p>These are labeled in the UI and never block local work when unreachable:</p>
          <ul>
            {NETWORK_DEPENDENCIES.map((entry) => (
              <li key={entry}>{entry}</li>
            ))}
          </ul>
        </section>
      </div>
      <p className="settings-note">
        JsSandbox is local-first: editing, running snippets, history, snapshots, backups and
        exports never wait on the network. Network features fail gracefully with their own
        messages so offline work continues uninterrupted.
      </p>
    </Modal>
  )
}
