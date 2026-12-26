import { useCallback, useEffect, useMemo, useRef } from 'react'
import Editor, { type OnMount } from '@monaco-editor/react'
import * as monaco from 'monaco-editor'
import type { Language } from '../../../shared/types'
import type { EditorSettings, ThemeId } from '../types'
import type { RunMarker } from '../hooks/useRunner'
import type { VimMode } from 'monaco-vim'

export interface TestGutterMarker {
  line: number
  status: 'passed' | 'failed'
  message: string
}

interface EditorPaneProps {
  tabId: string
  code: string
  language: Language
  theme: ThemeId
  settings: EditorSettings
  marker: RunMarker | null
  testMarkers?: TestGutterMarker[]
  onChange: (value: string) => void
  onRun: () => void
  onCursor: (position: { line: number; column: number }) => void
}

const EDITOR_LANGUAGE: Record<Language, string> = {
  javascript: 'javascript',
  typescript: 'typescript',
  jsx: 'javascript',
  tsx: 'typescript'
}

const FILE_EXTENSION: Record<Language, string> = {
  javascript: 'js',
  typescript: 'ts',
  jsx: 'jsx',
  tsx: 'tsx'
}

export const IGNORED_INLINE_CODES = new Set(['6133', '6138', '6192', '6196', '6198', '6199'])
const MAX_INLINE_LINES = 250
const EMPTY_TEST_MARKERS: TestGutterMarker[] = []

export function markerCode(marker: monaco.editor.IMarker): string {
  if (typeof marker.code === 'string') return marker.code
  if (marker.code && typeof marker.code === 'object' && 'value' in marker.code) {
    return String(marker.code.value)
  }
  return ''
}

function truncateInline(value: string, max = 150): string {
  const text = value.replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

export function EditorPane({
  tabId,
  code,
  language,
  theme,
  settings,
  marker,
  testMarkers = EMPTY_TEST_MARKERS,
  onChange,
  onRun,
  onCursor
}: EditorPaneProps) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const markerRef = useRef<RunMarker | null>(marker)
  markerRef.current = marker
  const testMarkersRef = useRef<TestGutterMarker[]>(testMarkers)
  testMarkersRef.current = testMarkers
  const inlineRef = useRef(settings.inlineDiagnostics)
  inlineRef.current = settings.inlineDiagnostics
  const vimModeRef = useRef(settings.vimMode)
  vimModeRef.current = settings.vimMode
  const vimStatusRef = useRef<HTMLDivElement>(null)
  const vimDisposableRef = useRef<VimMode | null>(null)

  const decorationsRef = useRef<string[]>([])
  const logpointDecorationsRef = useRef<string[]>([])
  const testDecorationsRef = useRef<string[]>([])
  const diagnosticsTimerRef = useRef<number | null>(null)
  const diagnosticsDisposablesRef = useRef<monaco.IDisposable[]>([])
  const refreshDiagnosticsRef = useRef<(() => void) | null>(null)

  const onRunRef = useRef(onRun)
  useEffect(() => {
    onRunRef.current = onRun
  }, [onRun])

  const editorOptions = useMemo<monaco.editor.IStandaloneEditorConstructionOptions>(
    () => ({
      fontSize: settings.fontSize,
      fontFamily: settings.fontFamily,
      fontLigatures: settings.fontLigatures,
      lineHeight: Math.round(settings.fontSize * 1.62),
      minimap: { enabled: settings.minimap },
      wordWrap: settings.wordWrap ? 'on' : 'off',
      wrappingIndent: 'indent',
      scrollBeyondLastLine: false,
      automaticLayout: true,
      smoothScrolling: true,
      cursorBlinking: 'smooth',
      cursorSmoothCaretAnimation: 'on',
      padding: { top: 14, bottom: 14 },
      lineNumbers: settings.lineNumbers ? 'on' : 'off',
      lineNumbersMinChars: 3,
      glyphMargin: true,
      folding: true,
      renderLineHighlight: settings.highlightActiveLine ? 'all' : 'none',
      renderWhitespace: settings.invisibles ? 'all' : 'selection',
      autoClosingBrackets: settings.autoCloseBrackets ? 'languageDefined' : 'never',
      autoClosingQuotes: settings.autoCloseBrackets ? 'languageDefined' : 'never',
      bracketPairColorization: { enabled: true },
      guides: { bracketPairs: true, indentation: true },
      tabSize: settings.tabSize,
      insertSpaces: true,
      fixedOverflowWidgets: true,
      overviewRulerBorder: false,
      hideCursorInOverviewRuler: true,
      suggest: { showWords: settings.suggestions },
      suggestOnTriggerCharacters: settings.suggestions,
      quickSuggestions: settings.suggestions
        ? { other: true, comments: false, strings: false }
        : false,
      hover: { enabled: settings.hoverInfo ? 'on' : 'off' },
      parameterHints: { enabled: settings.signatures },
      scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
      ariaLabel: 'Code editor'
    }),
    [
      settings.fontSize,
      settings.fontFamily,
      settings.fontLigatures,
      settings.tabSize,
      settings.wordWrap,
      settings.minimap,
      settings.lineNumbers,
      settings.inlineDiagnostics,
      settings.highlightActiveLine,
      settings.invisibles,
      settings.autoCloseBrackets,
      settings.suggestions,
      settings.hoverInfo,
      settings.signatures
    ]
  )

  const applyMarkers = useCallback((current: RunMarker | null) => {
    const editor = editorRef.current
    const model = editor?.getModel()
    if (!model) return
    if (!current) {
      monaco.editor.setModelMarkers(model, 'jssandbox', [])
      return
    }
    monaco.editor.setModelMarkers(model, 'jssandbox', [
      {
        severity: monaco.MarkerSeverity.Error,
        message: current.message,
        startLineNumber: current.line,
        startColumn: current.column,
        endLineNumber: current.line,
        endColumn: current.column + Math.max(1, current.length)
      }
    ])
  }, [])

  useEffect(() => {
    applyMarkers(marker)
  }, [marker, language, tabId, applyMarkers])

  const applyTestMarkers = useCallback((markers: TestGutterMarker[]) => {
    const editor = editorRef.current
    const model = editor?.getModel()
    if (!editor || !model) return
    const decorations: monaco.editor.IModelDeltaDecoration[] = markers
      .filter((entry) => Number.isFinite(entry.line) && entry.line > 0)
      .slice(0, 200)
      .map((entry) => {
        const line = Math.min(Math.max(1, Math.round(entry.line)), model.getLineCount())
        return {
          range: new monaco.Range(line, 1, line, 1),
          options: {
            isWholeLine: false,
            glyphMarginClassName:
              entry.status === 'passed'
                ? 'jssandbox-glyph-test-pass'
                : 'jssandbox-glyph-test-fail',
            glyphMarginHoverMessage: {
              value: entry.message
            }
          }
        }
      })
    testDecorationsRef.current = editor.deltaDecorations(
      testDecorationsRef.current,
      decorations
    )
  }, [])

  useEffect(() => {
    applyTestMarkers(testMarkers)
  }, [testMarkers, language, tabId, applyTestMarkers])

  useEffect(() => {
    editorRef.current
      ?.getModel()
      ?.updateOptions({ tabSize: settings.tabSize, insertSpaces: true })
  }, [settings.tabSize, tabId, language])

  useEffect(() => {
    decorationsRef.current = []
    logpointDecorationsRef.current = []
    testDecorationsRef.current = []
    refreshDiagnosticsRef.current?.()
  }, [tabId, language])

  useEffect(() => {
    refreshDiagnosticsRef.current?.()
  }, [settings.inlineDiagnostics, marker])

  const applyVimMode = useCallback(() => {
    const editor = editorRef.current
    if (!editor) return

    if (!vimModeRef.current) {
      vimDisposableRef.current?.dispose()
      vimDisposableRef.current = null
      return
    }
    if (vimDisposableRef.current) return

    void import('monaco-vim')
      .then(({ initVimMode }) => {
        if (!vimModeRef.current || !editorRef.current || vimDisposableRef.current) return
        vimDisposableRef.current = initVimMode(editorRef.current, vimStatusRef.current)
      })
      .catch((error) => {
        console.error('Could not enable Vim mode', error)
      })
  }, [])

  useEffect(() => {
    applyVimMode()
  }, [settings.vimMode, applyVimMode])

  useEffect(() => {
    return () => {
      vimDisposableRef.current?.dispose()
      vimDisposableRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => {
      if (diagnosticsTimerRef.current !== null) {
        window.clearTimeout(diagnosticsTimerRef.current)
      }
      for (const disposable of diagnosticsDisposablesRef.current) {
        disposable.dispose()
      }
      diagnosticsDisposablesRef.current = []
    }
  }, [])

  const handleMount: OnMount = useCallback(
    (editor) => {
      editorRef.current = editor
      applyMarkers(markerRef.current)
      applyTestMarkers(testMarkersRef.current)
      editor.getModel()?.updateOptions({ tabSize: settings.tabSize, insertSpaces: true })
      editor.focus()
      applyVimMode()

      editor.addAction({
        id: 'jssandbox.run-snippet',
        label: 'Run snippet',
        keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 0,
        run: () => onRunRef.current()
      })

      editor.onDidChangeCursorPosition((event) => {
        onCursor({ line: event.position.lineNumber, column: event.position.column })
      })

      const refreshDiagnostics = () => {
        const model = editor.getModel()
        if (!model) return

        if (!inlineRef.current) {
          if (decorationsRef.current.length) {
            decorationsRef.current = editor.deltaDecorations(decorationsRef.current, [])
          }
          return
        }

        const markers = monaco.editor
          .getModelMarkers({ resource: model.uri })
          .filter(
            (entry) =>
              entry.severity === monaco.MarkerSeverity.Error ||
              entry.severity === monaco.MarkerSeverity.Warning
          )
          .filter((entry) => !IGNORED_INLINE_CODES.has(markerCode(entry)))
          .slice(0, MAX_INLINE_LINES)

        if (markers.length === 0) {
          if (decorationsRef.current.length) {
            decorationsRef.current = editor.deltaDecorations(decorationsRef.current, [])
          }
          return
        }

        interface LineDiagnostics {
          severity: number
          markers: monaco.editor.IMarker[]
        }

        const byLine = new Map<number, LineDiagnostics>()
        for (const entry of markers) {
          const line = Math.min(Math.max(entry.startLineNumber, 1), model.getLineCount())
          const current = byLine.get(line) ?? { severity: 0, markers: [] }
          current.severity = Math.max(current.severity, entry.severity)
          current.markers.push(entry)
          byLine.set(line, current)
        }

        const decorations: monaco.editor.IModelDeltaDecoration[] = []

        for (const [line, info] of [...byLine.entries()].slice(0, MAX_INLINE_LINES)) {
          const isError = info.severity === monaco.MarkerSeverity.Error
          const messages = [...new Set(info.markers.map((entry) => entry.message))]
          const inlineText = truncateInline(messages.join(' · '))
          const hover = info.markers
            .map((entry) => {
              const codeValue = markerCode(entry)
              const label =
                entry.severity === monaco.MarkerSeverity.Error ? 'Error' : 'Warning'
              return `**${label}${codeValue ? ` ${codeValue}` : ''}**\n\n${entry.message}`
            })
            .join('\n\n---\n\n')
          const maxColumn = model.getLineMaxColumn(line)

          decorations.push({
            range: new monaco.Range(line, 1, line, maxColumn),
            options: {
              showIfCollapsed: true,
              after: {
                content: `  ${isError ? '✕' : '▲'} ${inlineText}`,
                inlineClassName: isError
                  ? 'jssandbox-inline-error'
                  : 'jssandbox-inline-warning'
              },
              hoverMessage: { value: hover },
              stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges
            }
          })

          decorations.push({
            range: new monaco.Range(line, 1, line, 1),
            options: {
              isWholeLine: true,
              className: isError
                ? 'jssandbox-diagnostic-line-error'
                : 'jssandbox-diagnostic-line-warning',
              glyphMarginClassName: isError ? 'jssandbox-glyph-error' : 'jssandbox-glyph-warning'
            }
          })
        }

        decorationsRef.current = editor.deltaDecorations(decorationsRef.current, decorations)
      }

      refreshDiagnosticsRef.current = refreshDiagnostics

      const toggleLogpoint = (lineNumber: number) => {
        const model = editor.getModel()
        if (!model) return
        const line = Math.min(Math.max(1, lineNumber), model.getLineCount())
        const content = model.getLineContent(line)
        const marker = content.match(/(^|\s)\/\/\?.*$/)
        editor.focus()
        editor.pushUndoStop()
        if (marker) {
          const startColumn = content.length - marker[0].length + 1
          editor.executeEdits('jssandbox-logpoint', [
            {
              range: new monaco.Range(line, startColumn, line, content.length + 1),
              text: ''
            }
          ])
        } else {
          const column = content.length + 1
          editor.executeEdits('jssandbox-logpoint', [
            {
              range: new monaco.Range(line, column, line, column),
              text: content.trim() ? ' //?' : '//?'
            }
          ])
        }
        editor.pushUndoStop()
      }

      const refreshLogpoints = () => {
        const model = editor.getModel()
        if (!model) return
        const decorations: monaco.editor.IModelDeltaDecoration[] = []
        for (let line = 1; line <= model.getLineCount(); line += 1) {
          if (/(^|\s)\/\/\?/.test(model.getLineContent(line))) {
            decorations.push({
              range: new monaco.Range(line, 1, line, 1),
              options: {
                glyphMarginClassName: 'jssandbox-logpoint',
                glyphMarginHoverMessage: {
                  value: 'Magic comment logpoint — click the gutter to toggle'
                }
              }
            })
          }
        }
        logpointDecorationsRef.current = editor.deltaDecorations(
          logpointDecorationsRef.current,
          decorations
        )
      }

      const debouncedRefresh = () => {
        if (diagnosticsTimerRef.current !== null) {
          window.clearTimeout(diagnosticsTimerRef.current)
        }
        diagnosticsTimerRef.current = window.setTimeout(refreshDiagnostics, 100)
      }

      diagnosticsDisposablesRef.current.push(
        editor.onDidChangeModelContent(() => {
          debouncedRefresh()
          refreshLogpoints()
        }),
        editor.onDidChangeModel(() => {
          decorationsRef.current = []
          logpointDecorationsRef.current = []
          debouncedRefresh()
          refreshLogpoints()
        }),
        editor.onMouseDown((event) => {
          if (event.target.type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN) return
          const line = event.target.position?.lineNumber
          if (!line) return
          event.event.preventDefault?.()
          toggleLogpoint(line)
        }),
        monaco.editor.onDidChangeMarkers((uris) => {
          const current = editor.getModel()
          if (!current) return
          if (uris.some((uri) => uri.toString() === current.uri.toString())) {
            refreshDiagnostics()
          }
        })
      )

      refreshDiagnostics()
      refreshLogpoints()
      onCursor({ line: 1, column: 1 })
    },
    [applyMarkers, applyTestMarkers, onCursor, settings.tabSize, applyVimMode]
  )

  const path = `file:///jssandbox/${tabId}/snippet.${FILE_EXTENSION[language]}`

  return (
    <div className="editor-wrap">
      <Editor
        height="100%"
        path={path}
        language={EDITOR_LANGUAGE[language]}
        value={code}
        onChange={(value) => onChange(value ?? '')}
        onMount={handleMount}
        theme={theme}
        options={editorOptions}
        loading={<div className="editor-loading">Loading editor…</div>}
      />
      <div
        ref={vimStatusRef}
        className={`vim-status ${settings.vimMode ? '' : 'is-hidden'}`}
        aria-hidden={!settings.vimMode}
      />
    </div>
  )
}
