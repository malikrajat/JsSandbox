import { useEffect, useRef, useState } from 'react'
import type { Runtime } from '../../../shared/types'
import type { ConsoleEntry } from '../hooks/useRunner'
import { RUNTIME_LABELS } from '../types'
import { SparkIcon, TerminalIcon } from './icons'

interface ConsolePaneProps {
  entries: ConsoleEntry[]
  isMac: boolean
  running: boolean
  runtime: Runtime
}

const GUTTER: Record<ConsoleEntry['kind'], string> = {
  log: '›',
  info: 'i',
  warn: '▲',
  error: '✕',
  debug: '·',
  trace: '≡',
  result: '→'
}

export function ConsolePane({ entries, isMac, running, runtime }: ConsolePaneProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)
  const [copiedId, setCopiedId] = useState<number | null>(null)

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    if (stickToBottom.current) {
      element.scrollTop = element.scrollHeight
    }
  }, [entries])

  useEffect(() => {
    if (entries.length === 0) {
      stickToBottom.current = true
      if (scrollRef.current) scrollRef.current.scrollTop = 0
    }
  }, [entries.length])

  const handleScroll = () => {
    const element = scrollRef.current
    if (!element) return
    stickToBottom.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 64
  }

  const copyEntry = async (entry: ConsoleEntry) => {
    try {
      await navigator.clipboard.writeText(entry.title ? `${entry.title}\n${entry.text}` : entry.text)
      setCopiedId(entry.id)
      window.setTimeout(() => setCopiedId((current) => (current === entry.id ? null : current)), 1200)
    } catch {
      // Clipboard access can be denied; there is nothing useful to show.
    }
  }

  return (
    <div className="console-body" ref={scrollRef} onScroll={handleScroll}>
      {entries.length === 0 ? (
        <div className="console-empty">
          <div className="console-empty-icon">
            {running ? <SparkIcon /> : <TerminalIcon />}
          </div>
          <h2>
            {running ? `Running in ${RUNTIME_LABELS[runtime]}…` : 'Output appears here'}
          </h2>
          <p>
            {running
              ? 'Results stream in as soon as your code produces them.'
              : runtime === 'browser'
                ? 'Browser code runs in a sandboxed preview. DOM output appears in the web view and logs appear here.'
                : runtime === 'hybrid'
                  ? 'Browser & Node.js code runs with Node APIs and a DOM. A rendered DOM snapshot appears in the preview.'
                  : 'Write JavaScript or TypeScript on the left. JsSandbox executes it in a real Node.js process and shows logs, errors, and the final value.'}
          </p>
          {!running && (
            <div className="kbd-row">
              <span className="kbd">{isMac ? '⌘' : 'Ctrl'}</span>
              <span className="kbd">↵</span>
              <span className="kbd-hint">to run</span>
            </div>
          )}
        </div>
      ) : (
        entries.map((entry) => (
          <div className={`entry entry-${entry.kind}`} key={entry.id}>
            <span className="entry-gutter" aria-hidden="true">
              {GUTTER[entry.kind]}
            </span>
            <div className="entry-content">
              {entry.title && <div className="entry-title">{entry.title}</div>}
              <pre className="entry-text">{entry.text}</pre>
            </div>
            {entry.line !== undefined && (
              <span className="entry-line" title={`Line ${entry.line}`}>
                L{entry.line}
              </span>
            )}
            <button
              type="button"
              className="copy-button"
              onClick={() => void copyEntry(entry)}
              title="Copy this output"
            >
              {copiedId === entry.id ? 'Copied' : 'Copy'}
            </button>
          </div>
        ))
      )}
    </div>
  )
}
