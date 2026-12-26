import type { AiChatRequest } from '../../../shared/types'
import type { SecretFinding } from '../lib/privacy'
import { Modal } from './Modal'

interface AiPayloadPreviewDialogProps {
  open: boolean
  request: AiChatRequest | null
  findings: SecretFinding[]
  total: number
  pending: boolean
  onClose: () => void
  onConfirm: () => void
}

export function AiPayloadPreviewDialog({
  open,
  request,
  findings,
  total,
  pending,
  onClose,
  onConfirm
}: AiPayloadPreviewDialogProps) {
  if (!open || !request) return null
  return (
    <Modal
      title="AI request preview"
      subtitle="The exact payload after privacy redaction. Your API key stays in the Rust backend and is never included."
      className="modal-ai-payload"
      onClose={onClose}
      footer={
        <div className="update-prompt-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="primary-button" onClick={onConfirm}>
            {pending ? 'Send redacted payload' : 'Send this request'}
          </button>
        </div>
      }
    >
      <div className="ai-payload-meta">
        <span>{request.providerId || request.provider}</span>
        <span>{request.model}</span>
        <span className="ai-payload-url">{request.baseUrl}</span>
      </div>
      <div className={`privacy-summary ${total > 0 ? 'has-redactions' : 'is-clean'}`}>
        <strong>
          {total > 0
            ? `Privacy guard redacted ${total} potential secret${total === 1 ? '' : 's'}`
            : 'No secrets detected in this request'}
        </strong>
        {findings.length > 0 && (
          <ul>
            {findings.map((finding) => (
              <li key={finding.label}>
                {finding.label}: {finding.count}
              </li>
            ))}
          </ul>
        )}
      </div>
      <label className="field">
        <span>Payload JSON</span>
        <textarea
          className="text-input mono ai-payload-json"
          readOnly
          rows={16}
          value={JSON.stringify(request, null, 2)}
          spellCheck={false}
          aria-label="AI request payload JSON"
        />
      </label>
      <p className="settings-note">
        Redaction covers common token patterns and enabled Secret environment values. Review the
        exact system prompt, messages and context before sending.
      </p>
    </Modal>
  )
}
