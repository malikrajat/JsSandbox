import { useEffect, useMemo, useRef, useState } from 'react'
import type { LabBenchResult, LabTestResult, Runtime } from '../../../shared/types'
import type { ConsoleEntry, TimelineEntry } from '../types'
import { RUNTIME_LABELS } from '../types'
import type { SnapshotComparisonStatus } from '../lib/snapshot'
import { ErrorExplainerCard } from './ErrorExplainerCard'
import { LabPanel, type LabPanelProps } from './LabPanel'
import { ValueInspector } from './ValueInspector'
import { SparkIcon, TerminalIcon } from './icons'

export type ConsoleView = 'console' | 'timeline' | 'tests' | 'bench'
export type SnapshotBadgeStatus = SnapshotComparisonStatus | 'pending'

interface ConsolePaneProps {
  entries: ConsoleEntry[]
  timeline: TimelineEntry[]
  tests: LabTestResult[]
  benches: LabBenchResult[]
  view: ConsoleView
  onViewChange: (view: ConsoleView) => void
  isMac: boolean
  running: boolean
  runtime: Runtime
  code: string
  snapshotStatus: SnapshotBadgeStatus
  onOpenSnapshots: () => void
  onCopyRunMarkdown: () => void
  lab: Omit<LabPanelProps, 'mode' | 'tests' | 'benches' | 'running'>
  onJumpToLine?: (line: number) => void
  onRemoveEntries?: (ids: number[]) => void
  onTrySuggestion: (code: string) => void
  onOpenDocs: (url: string) => void
  onAskAiFix: (errorText: string) => void
  onExplainRun: () => void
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

type LevelFilter = 'all' | 'results' | 'errors' | 'warnings' | 'logs'

function matchesLevel(entry: ConsoleEntry, filter: LevelFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'results') return entry.kind === 'result'
  if (filter === 'errors') return entry.kind === 'error'
  if (filter === 'warnings') return entry.kind === 'warn'
  return entry.kind === 'log' || entry.kind === 'info' || entry.kind === 'debug' || entry.kind === 'trace'
}

interface DisplayGroup {
  entry: ConsoleEntry
  count: number
  ids: number[]
}

const SNAPSHOT_LABEL: Record<SnapshotBadgeStatus, string> = {
  missing: 'Save snapshot',
  pending: 'Run to snapshot',
  match: 'Snapshot ✓',
  changed: 'Snapshot changed'
}

export function ConsolePane({
  entries,
  timeline,
  tests,
  benches,
  view,
  onViewChange,
  isMac,
  running,
  runtime,
  code,
  snapshotStatus,
  onOpenSnapshots,
  onCopyRunMarkdown,
  lab,
  onJumpToLine,
  onRemoveEntries,
  onTrySuggestion,
  onOpenDocs,
  onAskAiFix,
  onExplainRun
}: ConsolePaneProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)
  const [copiedId, setCopiedId] = useState<number | null>(null)
  const [pinned, setPinned] = useState<ConsoleEntry[]>([])
  const [search, setSearch] = useState('')
  const [useRegex, setUseRegex] = useState(false)
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all')
  const [groupRepeated, setGroupRepeated] = useState(false)
  const [explainedId, setExplainedId] = useState<number | null>(null)

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    if (stickToBottom.current && view === 'console') {
      element.scrollTop = element.scrollHeight
    }
  }, [entries, view])

  useEffect(() => {
    if (entries.length === 0) {
      stickToBottom.current = true
      if (scrollRef.current) scrollRef.current.scrollTop = 0
    }
  }, [entries.length])

  useEffect(() => {
    if (explainedId !== null && !entries.some((entry) => entry.id === explainedId && entry.kind === 'error')) {
      setExplainedId(null)
    }
  }, [entries, explainedId])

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

  const togglePin = (entry: ConsoleEntry) => {
    setPinned((previous) =>
      previous.some((item) => item.id === entry.id)
        ? previous.filter((item) => item.id !== entry.id)
        : [...previous, { ...entry }]
    )
  }

  const visible = useMemo(() => {
    let pattern: RegExp | null = null
    if (search.trim()) {
      try {
        pattern = useRegex
          ? new RegExp(search, 'i')
          : new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
      } catch {
        pattern = null
      }
    }
    const pinnedIds = new Set(pinned.map((entry) => entry.id))
    const filtered = entries.filter((entry) => {
      if (pinnedIds.has(entry.id)) return false
      if (!matchesLevel(entry, levelFilter)) return false
      if (!pattern) return !search.trim()
      return pattern.test(`${entry.title ?? ''} ${entry.text}`)
    })
    if (!groupRepeated) {
      return filtered.map<DisplayGroup>((entry) => ({ entry, count: 1, ids: [entry.id] }))
    }
    const groups: DisplayGroup[] = []
    for (const entry of filtered) {
      const previous = groups[groups.length - 1]
      if (
        previous &&
        previous.entry.kind === entry.kind &&
        previous.entry.text === entry.text &&
        previous.entry.title === entry.title
      ) {
        previous.count += 1
        previous.ids.push(entry.id)
      } else {
        groups.push({ entry, count: 1, ids: [entry.id] })
      }
    }
    return groups
  }, [entries, groupRepeated, levelFilter, pinned, search, useRegex])

  const pinnedVisible = useMemo(() => {
    if (!search.trim()) return pinned
    try {
      const pattern = useRegex
        ? new RegExp(search, 'i')
        : new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
      return pinned.filter((entry) => pattern.test(`${entry.title ?? ''} ${entry.text}`))
    } catch {
      return pinned
    }
  }, [pinned, search, useRegex])

  const renderEntry = (
    entry: ConsoleEntry,
    options?: { count?: number; ids?: number[]; pinnedEntry?: boolean }
  ) => {
    const explained = explainedId === entry.id
    return (
      <div className={`entry entry-${entry.kind}`} key={entry.id}>
        <span className="entry-gutter" aria-hidden="true">
          {GUTTER[entry.kind]}
        </span>
        <div className="entry-content">
          {entry.title && <div className="entry-title">{entry.title}</div>}
          {entry.inspect ? (
            <ValueInspector root={entry.inspect} />
          ) : (
            <pre className="entry-text">{entry.text}</pre>
          )}
          {entry.kind === 'error' && (
            <div className="entry-error-tools">
              <button
                type="button"
                className="link-button entry-explain-button"
                aria-expanded={explained}
                onClick={() => setExplainedId(explained ? null : entry.id)}
              >
                {explained ? 'Hide error explanation' : 'Explain this error'}
              </button>
            </div>
          )}
          {entry.kind === 'error' && explained && (
            <ErrorExplainerCard
              text={`${entry.title ? `${entry.title}\n` : ''}${entry.text}`}
              runtime={runtime}
              code={code}
              onTrySuggestion={onTrySuggestion}
              onOpenDocs={onOpenDocs}
              onAskAiFix={onAskAiFix}
            />
          )}
        </div>
        {options?.count && options.count > 1 && (
          <span className="entry-repeat" title={`Repeated ${options.count} times`}>
            ×{options.count}
          </span>
        )}
        {entry.line !== undefined && (
          <button
            type="button"
            className="entry-line"
            title={`Go to line ${entry.line}`}
            onClick={() => onJumpToLine?.(entry.line!)}
          >
            L{entry.line}
          </button>
        )}
        <button
          type="button"
          className={`entry-action ${options?.pinnedEntry ? 'is-pinned' : ''}`}
          onClick={() => togglePin(entry)}
          title={options?.pinnedEntry ? 'Unpin entry' : 'Pin entry'}
        >
          {options?.pinnedEntry ? '★' : '☆'}
        </button>
        {options?.ids && options.ids.length > 1 && onRemoveEntries && (
          <button
            type="button"
            className="entry-action"
            onClick={() => onRemoveEntries(options.ids ?? [])}
            title="Clear this group"
          >
            Clear
          </button>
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
    )
  }

  const testCount = tests.length
  const benchCount = benches.length

  return (
    <div className="console-shell">
      <div className="console-toolbar">
        <div className="console-toolbar-group" role="tablist" aria-label="Output views">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'console'}
            className={`console-tab ${view === 'console' ? 'is-active' : ''}`}
            onClick={() => onViewChange('console')}
          >
            Console
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'timeline'}
            className={`console-tab ${view === 'timeline' ? 'is-active' : ''}`}
            onClick={() => onViewChange('timeline')}
          >
            Timeline {timeline.length > 0 ? `(${timeline.length})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'tests'}
            className={`console-tab ${view === 'tests' ? 'is-active' : ''}`}
            onClick={() => onViewChange('tests')}
          >
            Tests {testCount > 0 ? `(${testCount})` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'bench'}
            className={`console-tab ${view === 'bench' ? 'is-active' : ''}`}
            onClick={() => onViewChange('bench')}
          >
            Bench {benchCount > 0 ? `(${benchCount})` : ''}
          </button>
        </div>

        {view === 'console' && (
          <>
            <div className="console-search">
              <input
                type="search"
                className="console-search-input"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Filter output…"
                aria-label="Filter console output"
              />
              <button
                type="button"
                className={`console-toggle ${useRegex ? 'is-active' : ''}`}
                onClick={() => setUseRegex((value) => !value)}
                title="Treat filter as a regular expression"
              >
                .*
              </button>
            </div>
            <select
              className="console-filter-select"
              value={levelFilter}
              onChange={(event) => setLevelFilter(event.target.value as LevelFilter)}
              aria-label="Filter console by level"
            >
              <option value="all">All levels</option>
              <option value="results">Results</option>
              <option value="errors">Errors</option>
              <option value="warnings">Warnings</option>
              <option value="logs">Logs</option>
            </select>
            <button
              type="button"
              className={`console-toggle ${groupRepeated ? 'is-active' : ''}`}
              onClick={() => setGroupRepeated((value) => !value)}
              title="Group repeated log lines"
            >
              Group
            </button>
          </>
        )}

        <button
          type="button"
          className="ghost-button tiny console-explain-run"
          onClick={onExplainRun}
          disabled={!running && entries.length === 0 && timeline.length === 0}
          title="Ask AI to explain this run using its output, errors and timeline"
        >
          <SparkIcon />
          Explain run
        </button>
        <button
          type="button"
          className={`snapshot-chip is-${snapshotStatus}`}
          onClick={onOpenSnapshots}
          title="Open output snapshots for this tab"
        >
          {SNAPSHOT_LABEL[snapshotStatus]}
        </button>
        <button
          type="button"
          className="ghost-button tiny console-copy-md"
          onClick={onCopyRunMarkdown}
          disabled={entries.length === 0}
          title="Copy this run as Markdown (code, output, runtime and timing)"
        >
          Copy MD
        </button>
      </div>

      {view === 'tests' || view === 'bench' ? (
        <div className="console-body lab-console-body">
          <LabPanel
            mode={view}
            tests={tests}
            benches={benches}
            running={running}
            {...lab}
          />
        </div>
      ) : (
        <div className="console-body" ref={scrollRef} onScroll={handleScroll}>
          {view === 'timeline' ? (
            timeline.length === 0 ? (
              <div className="console-empty">
                <div className="console-empty-icon">
                  <SparkIcon />
                </div>
                <h2>No expression timeline yet</h2>
                <p>
                  Run a snippet to see each top-level expression with its status, duration and
                  output. Click a row to jump to its line.
                </p>
              </div>
            ) : (
              <div className="timeline-table" role="table" aria-label="Expression timeline">
                <div className="timeline-row timeline-head" role="row">
                  <span>Status</span>
                  <span>Line</span>
                  <span>Duration</span>
                  <span>Output</span>
                </div>
                {timeline.map((entry) => (
                  <button
                    type="button"
                    role="row"
                    key={entry.id}
                    className={`timeline-row ${entry.status === 'error' ? 'is-error' : ''}`}
                    onClick={() => onJumpToLine?.(entry.line)}
                    title={`Jump to line ${entry.line}`}
                  >
                    <span className="timeline-status">
                      {entry.status === 'error' ? '✕ error' : '✓ ok'}
                    </span>
                    <span>L{entry.line}</span>
                    <span>{entry.durationMs} ms</span>
                    <span className="timeline-text">{entry.text || '—'}</span>
                  </button>
                ))}
              </div>
            )
          ) : pinnedVisible.length > 0 || entries.length > 0 ? (
            <>
              {pinnedVisible.length > 0 && (
                <div className="console-pinned">
                  <span className="console-section-label">Pinned</span>
                  {pinnedVisible.map((entry) => renderEntry(entry, { pinnedEntry: true }))}
                </div>
              )}
              {visible.length === 0 && entries.length > 0 ? (
                <div className="console-no-matches">No output matches the current filter.</div>
              ) : (
                visible.map((group) =>
                  renderEntry(group.entry, {
                    count: group.count,
                    ids: group.ids,
                    pinnedEntry: false
                  })
                )
              )}
            </>
          ) : (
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
          )}
        </div>
      )}
    </div>
  )
}
