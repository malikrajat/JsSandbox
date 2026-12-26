import { useEffect, useMemo, useRef, useState } from 'react'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { fuzzyScore } from '../lib/fuzzy'

export interface PaletteCommand {
  id: string
  title: string
  group?: string
  shortcut?: string
  keywords?: string
  run: () => void
}

interface CommandPaletteProps {
  open: boolean
  commands: PaletteCommand[]
  onClose: () => void
}

export function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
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
    const scored = commands
      .map((command) => {
        const haystack = `${command.title} ${command.group ?? ''} ${command.keywords ?? ''}`
        const score = fuzzyScore(query, haystack)
        return score === null ? null : { command, score }
      })
      .filter((entry): entry is { command: PaletteCommand; score: number } => entry !== null)
    if (!query.trim()) return scored.map((entry) => entry.command)
    return scored.sort((left, right) => right.score - left.score).map((entry) => entry.command)
  }, [commands, query])

  useEffect(() => {
    if (active >= results.length) setActive(Math.max(0, results.length - 1))
  }, [active, results.length])

  if (!open) return null

  const execute = (command: PaletteCommand | undefined) => {
    if (!command) return
    onClose()
    window.setTimeout(command.run, 0)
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
        aria-label="Command palette"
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
          placeholder="Type a command or search actions…"
          aria-label="Search commands"
          role="combobox"
          aria-expanded="true"
          aria-controls="command-palette-list"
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
        <div className="palette-list" role="listbox" id="command-palette-list">
          {results.length === 0 ? (
            <div className="palette-empty">No matching commands.</div>
          ) : (
            results.slice(0, 80).map((command, index) => (
              <button
                key={command.id}
                type="button"
                role="option"
                id={`palette-option-${index}`}
                tabIndex={-1}
                aria-selected={index === active}
                className={`palette-row ${index === active ? 'is-active' : ''}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => execute(command)}
              >
                <span className="palette-row-title">
                  {command.group && <span className="palette-group">{command.group}</span>}
                  {command.title}
                </span>
                {command.shortcut && (
                  <span className="palette-shortcut">{command.shortcut}</span>
                )}
              </button>
            ))
          )}
        </div>
        <div className="palette-foot">
          <span>↑↓ navigate</span>
          <span>↵ run</span>
          <span>Esc close</span>
        </div>
      </div>
    </div>
  )
}
