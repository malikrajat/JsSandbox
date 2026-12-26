import { useEffect, useRef, useState } from 'react'
import type { Runtime } from '../../../shared/types'
import type { Tab } from '../types'
import { RUNTIME_LABELS } from '../types'
import { CloseIcon, PlusIcon } from './icons'

interface TabStripProps {
  tabs: Tab[]
  activeId: string
  isMac: boolean
  languageLabel: string
  runtime: Runtime
  renameSignal: number
  onSelect: (id: string) => void
  onAdd: () => void
  onClose: (id: string) => void
  onRename: (id: string, name: string) => void
}

export function TabStrip({
  tabs,
  activeId,
  isMac,
  languageLabel,
  runtime,
  renameSignal,
  onSelect,
  onAdd,
  onClose,
  onRename
}: TabStripProps) {
  const stripRef = useRef<HTMLDivElement>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const cancelRenameRef = useRef(false)

  useEffect(() => {
    const active = stripRef.current?.querySelector<HTMLElement>('[data-active="true"]')
    active?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [activeId, tabs.length])

  useEffect(() => {
    if (!renameSignal) return
    const tab = tabs.find((entry) => entry.id === activeId)
    if (tab) {
      cancelRenameRef.current = false
      setEditingId(tab.id)
      setDraft(tab.name)
    }
    // Only react to explicit rename requests from the menu.
  }, [renameSignal])

  const beginRename = (tab: Tab) => {
    cancelRenameRef.current = false
    setEditingId(tab.id)
    setDraft(tab.name)
  }

  const commitRename = () => {
    if (editingId && !cancelRenameRef.current) onRename(editingId, draft)
    cancelRenameRef.current = false
    setEditingId(null)
  }

  return (
    <div className="tab-strip">
      <div className="tab-list" role="tablist" ref={stripRef}>
        {tabs.map((tab) => {
          const active = tab.id === activeId
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={active}
              data-active={active}
              className={`tab ${active ? 'is-active' : ''} tab-${tab.runtime}`}
              title={`${tab.name} · ${RUNTIME_LABELS[tab.runtime]}`}
              onClick={() => onSelect(tab.id)}
              onDoubleClick={() => beginRename(tab)}
              onAuxClick={(event) => {
                if (event.button === 1 && tabs.length > 1) {
                  event.preventDefault()
                  onClose(tab.id)
                }
              }}
            >
              <span className="tab-status" />
              {editingId === tab.id ? (
                <input
                  className="tab-rename"
                  value={draft}
                  autoFocus
                  onChange={(event) => setDraft(event.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      commitRename()
                    } else if (event.key === 'Escape') {
                      event.preventDefault()
                      cancelRenameRef.current = true
                      setEditingId(null)
                    }
                  }}
                  onClick={(event) => event.stopPropagation()}
                  aria-label="Tab name"
                />
              ) : (
                <span className="tab-name">{tab.name}</span>
              )}
              {tabs.length > 1 && (
                <button
                  type="button"
                  className="tab-close"
                  aria-label={`Close ${tab.name}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    onClose(tab.id)
                  }}
                >
                  <CloseIcon />
                </button>
              )}
            </div>
          )
        })}
        <button
          type="button"
          className="tab-add"
          onClick={onAdd}
          title={isMac ? 'New snippet (⌘T)' : 'New snippet (Ctrl+T)'}
        >
          <PlusIcon />
        </button>
      </div>
      <div className="tab-meta">
        <span className={`runtime-chip runtime-${runtime}`}>{RUNTIME_LABELS[runtime]}</span>
        <span className="tab-meta-separator" />
        <span>{languageLabel}</span>
      </div>
    </div>
  )
}
