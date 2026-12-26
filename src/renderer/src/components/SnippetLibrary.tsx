import { useEffect, useMemo, useState } from 'react'
import type { Snippet, Tab } from '../types'
import { LANGUAGE_LABELS, RUNTIME_LABELS } from '../types'
import { Modal } from './Modal'
import { LibraryIcon, TrashIcon } from './icons'

interface SnippetLibraryProps {
  open: boolean
  activeTab: Tab | null
  snippets: Snippet[]
  onClose: () => void
  onSave: (name: string, tab: Tab) => void
  onOpenSnippet: (snippet: Snippet) => void
  onDeleteSnippet: (id: string) => void
}

const DATE_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
})

export function SnippetLibrary({
  open,
  activeTab,
  snippets,
  onClose,
  onSave,
  onOpenSnippet,
  onDeleteSnippet
}: SnippetLibraryProps) {
  const [name, setName] = useState('')
  const [search, setSearch] = useState('')
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setName(activeTab?.name ?? 'Snippet')
    setSaved(false)
    setError(null)
    setPendingDelete(null)
  }, [open, activeTab?.id, activeTab?.name])

  useEffect(() => {
    if (!pendingDelete) return
    const timer = window.setTimeout(() => setPendingDelete(null), 3_500)
    return () => window.clearTimeout(timer)
  }, [pendingDelete])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return snippets
    return snippets.filter(
      (snippet) =>
        snippet.name.toLowerCase().includes(query) ||
        snippet.code.toLowerCase().includes(query) ||
        snippet.language.includes(query) ||
        snippet.runtime.includes(query) ||
        RUNTIME_LABELS[snippet.runtime].toLowerCase().includes(query)
    )
  }, [snippets, search])

  if (!open) return null

  const handleSave = () => {
    if (!activeTab) return
    if (!activeTab.code.trim()) {
      setError('This tab is empty. Write something first.')
      return
    }
    if (!name.trim()) {
      setError('Give the snippet a name.')
      return
    }
    onSave(name.trim(), activeTab)
    setSaved(true)
    setError(null)
    window.setTimeout(() => setSaved(false), 1_800)
  }

  return (
    <Modal
      title="Snippet library"
      subtitle="Save reusable pieces without keeping them all open."
      className="modal-snippets"
      onClose={onClose}
      footer={
        <span className="modal-foot-note">
          {snippets.length} saved {snippets.length === 1 ? 'snippet' : 'snippets'}
        </span>
      }
    >
      <div className="snippet-save">
        <div className="snippet-save-title">Save the current tab</div>
        <div className="snippet-save-row">
          <input
            className="text-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Snippet name"
            maxLength={80}
            onKeyDown={(event) => {
              if (event.key === 'Enter') handleSave()
            }}
          />
          <button type="button" className="primary-button" onClick={handleSave}>
            {saved ? 'Saved' : 'Save snippet'}
          </button>
        </div>
        {error && <div className="form-error">{error}</div>}
        {activeTab && (
          <div className="snippet-save-meta">
            {LANGUAGE_LABELS[activeTab.language]} ·{' '}
            {RUNTIME_LABELS[activeTab.runtime]} ·{' '}
            {activeTab.code.split('\n').length} lines
          </div>
        )}
      </div>

      <div className="snippet-search-row">
        <input
          className="text-input"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search snippets"
        />
      </div>

      <div className="snippet-list">
        {filtered.length === 0 ? (
          <div className="snippet-empty">
            <div className="snippet-empty-icon">
              <LibraryIcon />
            </div>
            <h3>{snippets.length === 0 ? 'No snippets yet' : 'Nothing matched'}</h3>
            <p>
              {snippets.length === 0
                ? 'Save the current tab and it will appear here, ready to reopen in one click.'
                : 'Try a different search term.'}
            </p>
          </div>
        ) : (
          filtered.map((snippet) => (
            <article className="snippet-card" key={snippet.id}>
              <div className="snippet-card-main">
                <div className="snippet-card-head">
                  <h3>{snippet.name}</h3>
                  <span className={`language-badge language-${snippet.language}`}>
                    {LANGUAGE_LABELS[snippet.language]}
                  </span>
                  {snippet.runtime !== 'node' && (
                    <span className={`language-badge language-${snippet.runtime}`}>
                      {RUNTIME_LABELS[snippet.runtime]}
                    </span>
                  )}
                </div>
                <pre className="snippet-preview">
                  {snippet.code.split('\n').slice(0, 4).join('\n')}
                </pre>
                <div className="snippet-card-meta">{DATE_FORMAT.format(snippet.updatedAt)}</div>
              </div>
              <div className="snippet-card-actions">
                <button
                  type="button"
                  className="primary-button small"
                  onClick={() => {
                    onOpenSnippet(snippet)
                    onClose()
                  }}
                >
                  Open
                </button>
                <button
                  type="button"
                  className={`ghost-button small danger ${pendingDelete === snippet.id ? 'is-confirming' : ''}`}
                  onClick={() => {
                    if (pendingDelete === snippet.id) {
                      onDeleteSnippet(snippet.id)
                      setPendingDelete(null)
                    } else {
                      setPendingDelete(snippet.id)
                    }
                  }}
                  title="Delete snippet"
                >
                  <TrashIcon />
                  {pendingDelete === snippet.id ? 'Confirm' : 'Delete'}
                </button>
              </div>
            </article>
          ))
        )}
      </div>
    </Modal>
  )
}
