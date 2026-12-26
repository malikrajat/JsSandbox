import { useEffect, useMemo, useState } from 'react'
import { Modal } from './Modal'

interface EmbedDialogProps {
  open: boolean
  title: string
  snippet: string
  documentHtml: string
  compiledCode: string
  onClose: () => void
}

export function EmbedDialog({
  open,
  title,
  snippet,
  documentHtml,
  compiledCode,
  onClose
}: EmbedDialogProps) {
  const [copied, setCopied] = useState(false)
  const [output, setOutput] = useState<string[]>([])
  const token = useMemo(
    () => `embed-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    [open, compiledCode]
  )

  useEffect(() => {
    if (open) {
      setCopied(false)
      setOutput([])
    }
  }, [open, snippet, compiledCode])

  useEffect(() => {
    if (!open) return
    const listener = (event: MessageEvent) => {
      const data = event.data as
        | {
            __jssandbox?: boolean
            type?: string
            token?: string
            text?: string
            title?: string
            level?: string
            status?: string
            line?: number
          }
        | null
      if (!data || data.__jssandbox !== true || data.token !== token) return
      if (data.type === 'ready') {
        const source = event.source as Window | null
        source?.postMessage(
          {
            __jssandbox: true,
            type: 'run',
            token,
            code: compiledCode,
            env: {},
            showUndefined: false
          },
          '*'
        )
        return
      }
      if (data.type === 'clear') {
        setOutput([])
        return
      }
      if (data.type === 'console' || data.type === 'result' || data.type === 'error') {
        const prefix =
          data.type === 'result'
            ? data.line
              ? `L${data.line} → `
              : '→ '
            : data.type === 'error'
              ? `${data.title ? `${data.title}: ` : ''}`
              : data.level && data.level !== 'log'
                ? `[${data.level}] `
                : ''
        setOutput((previous) => [...previous.slice(-40), `${prefix}${data.text ?? ''}`])
      }
    }
    window.addEventListener('message', listener)
    return () => window.removeEventListener('message', listener)
  }, [compiledCode, open, token])

  if (!open) return null

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard access can be denied; the textarea remains selectable.
    }
  }

  return (
    <Modal
      title="Embed snippet"
      subtitle="A read-only, runnable iframe for docs, blogs and portfolios. Works offline and needs no account."
      className="modal-embed"
      onClose={onClose}
      footer={
        <div className="update-prompt-actions">
          <button type="button" className="ghost-button" onClick={onClose}>
            Close
          </button>
          <button type="button" className="primary-button" onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy embed code'}
          </button>
        </div>
      }
    >
      <div className="embed-preview-wrap">
        <span className="update-section-label">Live preview — {title}</span>
        <iframe
          className="embed-preview-frame"
          title="Embed snippet preview"
          src={`./webview.html?token=${token}`}
          sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-pointer-lock"
          referrerPolicy="no-referrer"
        />
        <div className="embed-preview-output" aria-label="Embed preview output">
          {output.length === 0 ? (
            <span className="embed-preview-empty">Console output from the embed preview appears here.</span>
          ) : (
            output.map((line, index) => (
              <div className="embed-preview-line" key={`${index}-${line}`}>
                {line}
              </div>
            ))
          )}
        </div>
      </div>
      <label className="field">
        <span>Embed code</span>
        <textarea
          className="text-input mono embed-snippet"
          readOnly
          rows={5}
          value={snippet}
          spellCheck={false}
          aria-label="Embed iframe code"
        />
      </label>
      <p className="settings-note">
        Paste this HTML into any page or Markdown renderer that allows sandboxed iframes. The
        iframe contains the bundled snippet, preview and console output with no external
        requests or Node.js access.
      </p>
    </Modal>
  )
}
