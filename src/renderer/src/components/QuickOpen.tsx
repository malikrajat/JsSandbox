import { useEffect, useMemo, useRef, useState } from 'react'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { fuzzyScore } from '../lib/fuzzy'

export interface QuickOpenItem {
  id: string
  kind: 'tab' | 'file' | 'snippet' | 'action'
  title: string
  detail?: string
  run: () => void
}

interface QuickOpenProps {
  open: boolean
  items: QuickOpenItem[]
  onClose: () => void
}

export function QuickOpen({ open, items, onClose }: QuickOpenProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialogRef, open, onClose)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActive(0)
  }, [open])

  const results = useMemo(() => {
    const scored = items
      .map((item) => {
        const score = fuzzyScore(query, `${item.title} ${item.detail ?? ''}`)
        return score === null ? null : { item, score }
      })
      .filter((entry): entry is { item: QuickOpenItem; score: number } => entry !== null)
    if (!query.trim()) return scored.map((entry) => entry.item)
    return scored.sort((left, right) => right.score - left.score).map((entry) => entry.item)
  }, [items, query])

  useEffect(() => {
    if (active >= results.length) setActive(Math.max(0, results.length - 1))
  }, [active, results.length])

  if (!open) return null

  const execute = (item: QuickOpenItem | undefined) => {
    if (!item) return
    onClose()
    window.setTimeout(item.run, 0)
  }

  return (
    <div
      className="palette-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Quick open"
        tabIndex={-1}
        ref={dialogRef}
      >
        <input
          ref={inputRef}
          className="palette-input"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          placeholder="Go to tab, file or snippet…"
          aria-label="Quick open"
          role="combobox"
          aria-expanded="true"
          aria-controls="quick-open-list"
          aria-autocomplete="list"
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setActive((value) => Math.min(results.length - 1, value + 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setActive((value) => Math.max(0, value - 1))
            } else if (event.key === 'Enter') {
              event.preventDefault()
              execute(results[active])
            }
          }}
        />
        <div className="palette-list" role="listbox" id="quick-open-list">
          {results.length === 0 ? (
            <div className="palette-empty">No matching tabs, files, or snippets.</div>
          ) : (
            results.slice(0, 80).map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={index === active}
                className={`palette-row ${index === active ? 'is-active' : ''}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => execute(item)}
              >
                <span className="palette-row-title">
                  <span className={`palette-kind kind-${item.kind}`}>{item.kind}</span>
                  {item.title}
                </span>
                {item.detail && <span className="palette-shortcut">{item.detail}</span>}
              </button>
            ))
          )}
        </div>
        <div className="palette-foot">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>Esc close</span>
        </div>
      </div>
    </div>
  )
}
