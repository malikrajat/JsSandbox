import { useState } from 'react'
import type { LabBenchResult, LabTestResult } from '../../../shared/types'
import type { BenchBaseline } from '../types'
import { compareBenchmarks, formatBytes, formatMs, formatOps, summarizeTests } from '../lib/lab'

export interface LabPanelProps {
  mode: 'tests' | 'bench'
  tests: LabTestResult[]
  benches: LabBenchResult[]
  running: boolean
  watching: boolean
  currentTestLine: number | null
  baselines: BenchBaseline[]
  activeBaselineId: string | null
  onSelectBaseline: (id: string | null) => void
  onCreateBaseline: (label: string) => void
  onDeleteBaseline: (id: string) => void
  onRunTests: (mode: 'all' | 'current') => void
  onRunBench: () => void
  onToggleWatch: () => void
  onJumpToLine: (line: number) => void
  onCopyReport: () => void
}

function formatBaselineTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString()
  } catch {
    return String(timestamp)
  }
}

function formatDelta(value?: number): string {
  if (value === undefined || !Number.isFinite(value)) return '—'
  const rounded = Math.abs(value) >= 10 ? Math.round(value) : Number(value.toFixed(1))
  return `${rounded > 0 ? '+' : ''}${rounded}%`
}

export function LabPanel({
  mode,
  tests,
  benches,
  running,
  watching,
  currentTestLine,
  baselines,
  activeBaselineId,
  onSelectBaseline,
  onCreateBaseline,
  onDeleteBaseline,
  onRunTests,
  onRunBench,
  onToggleWatch,
  onJumpToLine,
  onCopyReport
}: LabPanelProps) {
  const [baselineLabel, setBaselineLabel] = useState('')
  const hasResults = tests.length > 0 || benches.length > 0
  const selectedBaseline = baselines.find((entry) => entry.id === activeBaselineId) ?? null

  if (mode === 'tests') {
    const summary = summarizeTests(tests)
    return (
      <div className="lab-panel" role="tabpanel" aria-label="Tests">
        <div className="lab-head">
          <div className="lab-summary">
            {tests.length > 0 ? (
              <>
                <span className="lab-pill is-passed">{summary.passed} passed</span>
                {summary.failed > 0 && (
                  <span className="lab-pill is-failed">{summary.failed} failed</span>
                )}
                <span className="lab-muted">{formatMs(summary.durationMs)} total</span>
              </>
            ) : (
              <span className="lab-muted">No test() calls ran yet.</span>
            )}
          </div>
          <div className="lab-actions">
            <button
              type="button"
              className="primary-button tiny"
              onClick={() => onRunTests('all')}
              disabled={running}
            >
              {running ? 'Running…' : 'Run all tests'}
            </button>
            <button
              type="button"
              className="ghost-button tiny"
              onClick={() => onRunTests('current')}
              disabled={running || currentTestLine === null}
              title={
                currentTestLine === null
                  ? 'Place the cursor on or below a test() call to run the nearest test'
                  : `Run the test at line ${currentTestLine}`
              }
            >
              Run current{currentTestLine ? ` (L${currentTestLine})` : ''}
            </button>
            <button
              type="button"
              className={`ghost-button tiny ${watching ? 'is-active' : ''}`}
              onClick={onToggleWatch}
              aria-pressed={watching}
              title="Re-run tests automatically whenever the snippet changes"
            >
              {watching ? '● Watch on' : 'Watch'}
            </button>
            <button
              type="button"
              className="ghost-button tiny"
              onClick={onCopyReport}
              disabled={!hasResults}
            >
              Copy report
            </button>
          </div>
        </div>

        {tests.length === 0 ? (
          <div className="lab-empty">
            <h3>Test your snippet inline</h3>
            <p>
              Call <code>test(name, fn)</code> and assert with <code>expect()</code>. A failing
              assertion marks its line in the gutter and shows expected vs actual here.
            </p>
            <pre className="lab-example">{`test('adds numbers', () => {\n  expect(1 + 1).toBe(2)\n})\n\ntest('rejects invalid input', () => {\n  expect(() => JSON.parse('{')).toThrow()\n})`}</pre>
          </div>
        ) : (
          <div className="lab-test-list">
            {tests.map((result) => (
              <article key={result.id} className={`lab-test-row is-${result.status}`}>
                <span className="lab-test-glyph" aria-hidden="true">
                  {result.status === 'passed' ? '✓' : '✕'}
                </span>
                <div className="lab-test-main">
                  <div className="lab-test-title">
                    <strong>
                      {result.suite && <span className="lab-suite">{result.suite} › </span>}
                      {result.name}
                    </strong>
                    <span className="lab-test-duration">{formatMs(result.durationMs)}</span>
                    {result.line !== undefined && (
                      <button
                        type="button"
                        className="lab-line-button"
                        onClick={() => onJumpToLine(result.line!)}
                        title={`Jump to line ${result.line}`}
                      >
                        L{result.line}
                      </button>
                    )}
                  </div>
                  {result.status === 'failed' && (
                    <div className="lab-failure">
                      {result.error && <pre className="lab-error">{result.error}</pre>}
                      {(result.expected !== undefined || result.actual !== undefined) && (
                        <div className="lab-diff-pair">
                          <div>
                            <span className="update-section-label">Expected</span>
                            <pre>{result.expected ?? 'undefined'}</pre>
                          </div>
                          <div>
                            <span className="update-section-label">Actual</span>
                            <pre>{result.actual ?? 'undefined'}</pre>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    )
  }

  const comparison = selectedBaseline ? compareBenchmarks(benches, selectedBaseline.results) : []
  const deltaByName = new Map(comparison.map((entry) => [entry.name, entry]))

  return (
    <div className="lab-panel" role="tabpanel" aria-label="Benchmarks">
      <div className="lab-head">
        <div className="lab-summary">
          {benches.length > 0 ? (
            <span className="lab-muted">
              {benches.length} benchmark{benches.length === 1 ? '' : 's'} · warmup, percentiles and
              memory captured
            </span>
          ) : (
            <span className="lab-muted">No bench() calls ran yet.</span>
          )}
        </div>
        <div className="lab-actions">
          <button
            type="button"
            className="primary-button tiny"
            onClick={onRunBench}
            disabled={running}
          >
            {running ? 'Running…' : 'Run benchmarks'}
          </button>
          <button
            type="button"
            className="ghost-button tiny"
            onClick={onCopyReport}
            disabled={!hasResults}
          >
            Copy report
          </button>
        </div>
      </div>

      {benches.length === 0 ? (
        <div className="lab-empty">
          <h3>Compare implementations</h3>
          <p>
            Wrap two or more functions in <code>bench(name, fn)</code>. JsSandbox warms each one up,
            measures latency percentiles and lets you save a baseline for version-to-version
            comparisons.
          </p>
          <pre className="lab-example">{`bench('for loop', () => {\n  let total = 0\n  for (let i = 0; i < 1000; i += 1) total += i\n  return total\n})\n\nbench('reduce', () => Array.from({ length: 1000 }).reduce((a, _, i) => a + i, 0))`}</pre>
        </div>
      ) : (
        <div className="lab-bench">
          <div className="bench-table-wrap">
            <table className="bench-table">
              <thead>
                <tr>
                  <th scope="col">Benchmark</th>
                  <th scope="col">ops/sec</th>
                  <th scope="col">p50</th>
                  <th scope="col">p95</th>
                  <th scope="col">Memory</th>
                  <th scope="col">Iterations</th>
                  <th scope="col">vs baseline</th>
                </tr>
              </thead>
              <tbody>
                {benches.map((bench) => {
                  const delta = deltaByName.get(bench.name)
                  return (
                    <tr key={bench.id}>
                      <td>
                        <strong>{bench.name}</strong>
                        {bench.line !== undefined && (
                          <button
                            type="button"
                            className="lab-line-button"
                            onClick={() => onJumpToLine(bench.line!)}
                          >
                            L{bench.line}
                          </button>
                        )}
                        {bench.error && <div className="lab-error-inline">{bench.error}</div>}
                      </td>
                      <td>{bench.error ? '—' : formatOps(bench.opsPerSec)}</td>
                      <td>{bench.error ? '—' : formatMs(bench.p50Ms)}</td>
                      <td>{bench.error ? '—' : formatMs(bench.p95Ms)}</td>
                      <td>{formatBytes(bench.memoryBytes)}</td>
                      <td>{bench.iterations.toLocaleString()}</td>
                      <td>
                        {delta && delta.opsDeltaPercent !== undefined ? (
                          <span className={`bench-delta is-${delta.status}`}>
                            {formatDelta(delta.opsDeltaPercent)}
                          </span>
                        ) : selectedBaseline ? (
                          <span className="lab-muted">new</span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="bench-baselines">
            <div className="bench-baseline-head">
              <span className="update-section-label">Baselines</span>
              <span className="lab-muted">
                Save this run and compare it after dependency, code or runtime changes.
              </span>
            </div>
            <div className="bench-baseline-controls">
              <label className="bench-baseline-select">
                <span>Compare with</span>
                <select
                  className="text-input"
                  value={activeBaselineId ?? ''}
                  onChange={(event) => onSelectBaseline(event.target.value || null)}
                  aria-label="Benchmark baseline"
                >
                  <option value="">No baseline</option>
                  {baselines.map((baseline) => (
                    <option key={baseline.id} value={baseline.id}>
                      {baseline.label} · {formatBaselineTime(baseline.createdAt)}
                    </option>
                  ))}
                </select>
              </label>
              <input
                className="text-input bench-baseline-label"
                value={baselineLabel}
                onChange={(event) => setBaselineLabel(event.target.value)}
                placeholder="New baseline label (e.g. v1.2 before refactor)"
                aria-label="New baseline label"
                maxLength={120}
              />
              <button
                type="button"
                className="ghost-button tiny"
                onClick={() => {
                  onCreateBaseline(baselineLabel.trim() || `Baseline ${baselines.length + 1}`)
                  setBaselineLabel('')
                }}
                disabled={benches.length === 0}
              >
                Save baseline
              </button>
              {selectedBaseline && (
                <button
                  type="button"
                  className="ghost-button tiny danger"
                  onClick={() => onDeleteBaseline(selectedBaseline.id)}
                >
                  Delete baseline
                </button>
              )}
            </div>
            {selectedBaseline && (
              <div className="bench-baseline-meta">
                <span>{selectedBaseline.runtime}</span>
                <span>v{selectedBaseline.appVersion}</span>
                <span>Node {selectedBaseline.nodeVersion}</span>
                <span>{selectedBaseline.platform}</span>
                <span>{selectedBaseline.results.length} rows</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
