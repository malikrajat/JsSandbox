import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { Runtime } from '../../../shared/types'
import type { Tab } from '../types'
import { RUNTIME_LABELS } from '../types'
import { isTabDirty } from '../lib/files'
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
  const tabRefs = useRef<Record<string, HTMLDivElement | null>>({})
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

  const activateTab = (index: number) => {
    if (tabs.length === 0) return
    const nextIndex = ((index % tabs.length) + tabs.length) % tabs.length
    const next = tabs[nextIndex]
    onSelect(next.id)
    window.requestAnimationFrame(() => tabRefs.current[next.id]?.focus())
  }

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>, index: number) => {
    if (editingId) return
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      activateTab(index + 1)
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      activateTab(index - 1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      activateTab(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      activateTab(tabs.length - 1)
    } else if (event.key === 'F2') {
      event.preventDefault()
      beginRename(tabs[index])
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(tabs[index].id)
    }
  }

  return (
    <div className="tab-strip">
      <div className="tab-list" role="tablist" aria-label="Open snippets" ref={stripRef}>
        {tabs.map((tab, index) => {
          const active = tab.id === activeId
          const dirty = isTabDirty(tab)
          return (
            <div
              key={tab.id}
              ref={(element) => {
                tabRefs.current[tab.id] = element
              }}
              role="tab"
              aria-selected={active}
              aria-controls="editor-panel"
              tabIndex={active ? 0 : -1}
              data-active={active}
              data-dirty={dirty ? 'true' : undefined}
              className={`tab ${active ? 'is-active' : ''} ${dirty ? 'is-dirty' : ''} tab-${tab.runtime}`}
              title={`${tab.name}${dirty ? ' · Unsaved changes' : ''} · ${RUNTIME_LABELS[tab.runtime]} · F2 to rename`}
              onClick={() => onSelect(tab.id)}
              onDoubleClick={() => beginRename(tab)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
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
                    event.stopPropagation()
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
              {dirty && (
                <span className="tab-dirty" aria-label="Unsaved changes" title="Unsaved changes">
                  •
                </span>
              )}
              {tabs.length > 1 && (
                <button
                  type="button"
                  className="tab-close"
                  tabIndex={active ? 0 : -1}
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
          aria-label="New snippet"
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
