import { useMemo, useState } from 'react'
import type { Runtime } from '../../../shared/types'
import { explainError } from '../lib/errorExplainer'
import { ExternalLinkIcon, SparkIcon } from './icons'

interface ErrorExplainerCardProps {
  text: string
  runtime: Runtime
  code?: string
  onTrySuggestion: (code: string) => void
  onOpenDocs: (url: string) => void
  onAskAiFix?: (errorText: string) => void
}

export function ErrorExplainerCard({
  text,
  runtime,
  code,
  onTrySuggestion,
  onOpenDocs,
  onAskAiFix
}: ErrorExplainerCardProps) {
  const explanation = useMemo(() => explainError(text, { runtime, code }), [code, runtime, text])
  const [copied, setCopied] = useState(false)

  const copySuggestion = async () => {
    if (!explanation.suggestion) return
    try {
      await navigator.clipboard.writeText(explanation.suggestion.code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard access can be denied.
    }
  }

  return (
    <section className="error-explainer" aria-label="Error explainer">
      <header className="error-explainer-head">
        <div>
          <span className="explainer-kicker">Error explainer · offline</span>
          <h4>{explanation.title}</h4>
        </div>
        <span className={`explainer-confidence is-${explanation.confidence}`}>
          {explanation.confidence} confidence
        </span>
      </header>
      <p className="explainer-summary">{explanation.summary}</p>
      <div className="explainer-section">
        <span className="update-section-label">Why this happens</span>
        <p>{explanation.cause}</p>
      </div>
      <div className="explainer-section">
        <span className="update-section-label">Likely fixes</span>
        <ul>
          {explanation.fixes.map((fix) => (
            <li key={fix}>{fix}</li>
          ))}
        </ul>
      </div>
      {explanation.suggestion && (
        <div className="explainer-suggestion">
          <div className="explainer-suggestion-head">
            <div>
              <span className="update-section-label">Try this: {explanation.suggestion.label}</span>
              {explanation.suggestion.note && (
                <p className="explainer-note">{explanation.suggestion.note}</p>
              )}
            </div>
            <div className="explainer-suggestion-actions">
              <button
                type="button"
                className="ghost-button tiny"
                onClick={() => void copySuggestion()}
              >
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                className="primary-button tiny"
                onClick={() => onTrySuggestion(explanation.suggestion!.code)}
              >
                Try in new tab
              </button>
            </div>
          </div>
          <pre className="explainer-code">{explanation.suggestion.code}</pre>
        </div>
      )}
      <footer className="explainer-foot">
        <button
          type="button"
          className="link-button explainer-docs"
          onClick={() => onOpenDocs(explanation.docsUrl)}
        >
          {explanation.docsLabel}
          <ExternalLinkIcon />
        </button>
        {onAskAiFix && (
          <button
            type="button"
            className="ghost-button tiny explainer-ai-fix"
            onClick={() => onAskAiFix(text)}
          >
            <SparkIcon />
            Fix with AI
          </button>
        )}
      </footer>
    </section>
  )
}
