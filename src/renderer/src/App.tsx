import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { confirm as confirmDialog } from '@tauri-apps/plugin-dialog'
import type {
  AppInfo,
  Language,
  Runtime,
  UpdateCheckResult,
  UpdateDownloadProgress,
  WorkspacePreview
} from '../../shared/types'
import { AboutDialog, type AboutTab } from './components/AboutDialog'
import { ActivityBar } from './components/ActivityBar'
import { AssistantPanel } from './components/AssistantPanel'
import { BugCapsuleDialog } from './components/BugCapsuleDialog'
import { CapsuleImportDialog } from './components/CapsuleImportDialog'
import { CommandPalette, type PaletteCommand } from './components/CommandPalette'
import { ConsolePane } from './components/ConsolePane'
import { EditorPane, IGNORED_INLINE_CODES, markerCode } from './components/EditorPane'
import { QuickOpen, type QuickOpenItem } from './components/QuickOpen'
import { RunsPanel } from './components/RunsPanel'
import { SettingsDialog, type SettingsSection } from './components/SettingsDialog'
import { SnippetLibrary } from './components/SnippetLibrary'
import { StatusBar } from './components/StatusBar'
import { TabStrip } from './components/TabStrip'
import { Toolbar } from './components/Toolbar'
import { UpdatePrompt } from './components/UpdatePrompt'
import { useAiConfig } from './hooks/useAiConfig'
import { useEnvVars } from './hooks/useEnvVars'
import { usePackageTypes } from './hooks/usePackageTypes'
import { useRecentFiles } from './hooks/useRecentFiles'
import { useRunHistory } from './hooks/useRunHistory'
import { useRunner, type RunnerState } from './hooks/useRunner'
import { useSettings } from './hooks/useSettings'
import { useSnippets } from './hooks/useSnippets'
import { useTabs } from './hooks/useTabs'
import { parseBugCapsule, type BugCapsule } from './lib/capsule'
import { buildStandaloneHtml } from './lib/exportHtml'
import { formatSnippet } from './lib/format'
import {
  PROJECT_DOCS_URL,
  PROJECT_ISSUES_URL,
  PROJECT_RELEASES_URL,
  PROJECT_SPONSOR_URL,
  PROJECT_TWITTER_URL
} from './lib/project'
import { REDACTED, redactEntries, redactText, secretRedactionList } from './lib/redact'
import { clamp, readJson, readString, writeJson, writeString } from './lib/storage'
import {
  DEFAULT_SETTINGS,
  LANGUAGE_LABELS,
  THEMES,
  getAiProvider,
  isLightTheme,
  type ConsoleEntry,
  type RunRecord,
  type ThemeId,
  type ThemeMode,
  type TimelineEntry,
  type WorkspaceLayout
} from './types'
import { GlobeIcon, TrashIcon } from './components/icons'

const VALID_ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/

const HYBRID_PLACEHOLDER = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:#0e1319;color:#8b98a9;font-family:system-ui,sans-serif}
body{display:grid;place-items:center;font-size:13px}
</style></head><body>Run DOM code to see a hybrid preview</body></html>`

const AUTO_UPDATE_INTERVAL_MS = 4 * 60 * 60 * 1000
const CRASH_SESSION_KEY = 'jssandbox:crash-session.v1'

interface CrashSnapshot {
  tabId: string
  code: string
  entries: ConsoleEntry[]
  timeline: TimelineEntry[]
  state: RunnerState
  durationMs: number | null
  marker: RunMarkerLike | null
  timestamp: number
}

interface RunMarkerLike {
  line: number
  column: number
  length: number
  message: string
}

function simpleHash(text: string): string {
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

type EditorMenuCommand =
  | 'undo'
  | 'redo'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'selectAll'
  | 'find'
  | 'replace'
  | 'toggleLineComment'
  | 'toggleBlockComment'

const EDITOR_MENU_COMMANDS: Record<EditorMenuCommand, string> = {
  undo: 'undo',
  redo: 'redo',
  cut: 'editor.action.clipboardCutAction',
  copy: 'editor.action.clipboardCopyAction',
  paste: 'editor.action.clipboardPasteAction',
  selectAll: 'editor.action.selectAll',
  find: 'actions.find',
  replace: 'editor.action.startFindReplaceAction',
  toggleLineComment: 'editor.action.commentLine',
  toggleBlockComment: 'editor.action.blockComment'
}

const FILE_LANGUAGES: Record<string, Language> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'tsx'
}

const LANGUAGE_EXTENSIONS: Record<Language, string> = {
  javascript: 'js',
  typescript: 'ts',
  jsx: 'jsx',
  tsx: 'tsx'
}

function languageFromPath(path: string): Language {
  const match = path.toLowerCase().match(/\.([a-z0-9]+)$/)
  return (match && FILE_LANGUAGES[match[1]]) || 'javascript'
}

function baseName(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] ?? path
}

function suggestedFileName(name: string, language: Language): string {
  const trimmed = name.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').slice(0, 100)
  const base = trimmed || 'Snippet'
  return /\.[a-z0-9]{1,5}$/i.test(base)
    ? base
    : `${base}.${LANGUAGE_EXTENSIONS[language]}`
}

function loadSplit(): number {
  const stored = Number(localStorage.getItem('jssandbox:split'))
  if (!Number.isFinite(stored) || stored < 30 || stored > 80) return 61
  return stored
}

function loadPreviewSplit(): number {
  const stored = Number(localStorage.getItem('jssandbox:previewSplit'))
  if (!Number.isFinite(stored) || stored < 22 || stored > 78) return 45
  return stored
}

export default function App() {
  const { settings, update: updateSettings } = useSettings()
  const {
    tabs,
    activeId,
    activeTab,
    selectTab,
    updateActive,
    updateTab,
    addTab,
    closeTab,
    reopenClosedTab,
    canReopenTab,
    renameTab,
    openSnippet
  } = useTabs({
    defaultLanguage: settings.defaultLanguage,
    defaultRuntime: settings.defaultRuntime
  })
  const { envVars, add: addEnv, update: updateEnv, remove: removeEnv } = useEnvVars()
  const { snippets, save: saveSnippet, remove: deleteSnippet } = useSnippets()
  const { config: aiConfig, update: updateAiConfig } = useAiConfig()
  const { runs, addRun, togglePin, removeRun, clearRuns } = useRunHistory()
  const { recentFiles, addRecentFile } = useRecentFiles()

  const secretValues = useMemo(() => secretRedactionList(envVars), [envVars])
  const allEnvValues = useMemo(
    () =>
      [
        ...new Set(
          envVars
            .filter((entry) => entry.enabled && entry.value.length >= 3)
            .map((entry) => entry.value)
        )
      ].sort((left, right) => right.length - left.length),
    [envVars]
  )

  const [cwd, setCwd] = useState(() => readString('jssandbox:cwd', ''))
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null)
  const [cursor, setCursor] = useState({ line: 1, column: 1 })
  const [split, setSplit] = useState(loadSplit)
  const [previewSplit, setPreviewSplit] = useState(loadPreviewSplit)
  const [snippetsOpen, setSnippetsOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('general')
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [aiUndo, setAiUndo] = useState<{ tabId: string; code: string; name: string } | null>(
    null
  )
  const [renameSignal, setRenameSignal] = useState(0)
  const [hasAiKey, setHasAiKey] = useState(false)
  const [packagesVersion, setPackagesVersion] = useState(0)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [aboutTab, setAboutTab] = useState<AboutTab>('jssandbox')
  const [updateOpen, setUpdateOpen] = useState(false)
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null)
  const [updateInstalling, setUpdateInstalling] = useState(false)
  const [updateProgress, setUpdateProgress] = useState<UpdateDownloadProgress | null>(null)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' } | null>(null)
  const [timelineView, setTimelineView] = useState(false)
  const [runsOpen, setRunsOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [quickOpenOpen, setQuickOpenOpen] = useState(false)
  const [capsuleOpen, setCapsuleOpen] = useState(false)
  const [capsuleBase, setCapsuleBase] = useState<Omit<BugCapsule, 'notes'> | null>(null)
  const [pendingCapsule, setPendingCapsule] = useState<{
    capsule: BugCapsule
    path: string
    name: string
  } | null>(null)
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true
  )

  const workspaceRef = useRef<HTMLDivElement>(null)
  const outputBodyRef = useRef<HTMLDivElement>(null)
  const lastRunKey = useRef<string | null>(null)
  const updateInfoRef = useRef<UpdateCheckResult | null>(null)
  const updateCheckBusyRef = useRef(false)
  const autoUpdateKeyRef = useRef('')
  const toastTimerRef = useRef<number | null>(null)
  const runMetaRef = useRef<{
    id: string
    code: string
    language: Language
    runtime: Runtime
    cwd: string
    envKeys: string[]
  } | null>(null)
  const recordedRunRef = useRef('')
  const crashRestoreAttemptedRef = useRef(false)
  const skipTabClearRef = useRef(false)

  const {
    entries,
    timeline,
    state,
    durationMs,
    marker,
    previewToken,
    hybridHtml,
    run,
    cancel,
    clear,
    removeEntries,
    restoreSnapshot,
    reportError
  } = useRunner()

  const packageTypes = usePackageTypes({
    cwd,
    code: activeTab.code,
    refreshKey: packagesVersion
  })

  const isMac = appInfo?.platform === 'darwin'
  const runtime = activeTab.runtime
  const language = activeTab.language
  const previewVisible =
    (runtime === 'browser' || runtime === 'hybrid') && activeTab.preview
  const aiProvider = getAiProvider(aiConfig.provider)
  const resolvedThemeMode: 'light' | 'dark' =
    settings.themeMode === 'system' ? (systemDark ? 'dark' : 'light') : settings.themeMode
  const effectiveTheme: ThemeId =
    resolvedThemeMode === 'light'
      ? isLightTheme(settings.theme)
        ? settings.theme
        : 'jssandbox-light'
      : isLightTheme(settings.theme)
        ? 'jssandbox-dark'
        : settings.theme
  const aiReady = hasAiKey || !aiProvider.keyRequired

  const envRecord = useMemo(() => {
    const record: Record<string, string> = {}
    for (const entry of envVars) {
      if (entry.enabled && VALID_ENV_KEY.test(entry.key)) {
        record[entry.key] = entry.value
      }
    }
    return record
  }, [envVars])

  const envCount = Object.keys(envRecord).length
  const envSignature = useMemo(
    () => JSON.stringify(Object.keys(envRecord).sort().map((key) => [key, envRecord[key]])),
    [envRecord]
  )

  const makeRunKey = useCallback(
    (code: string) =>
      [activeId, language, runtime, cwd, envSignature, code].join('\u0000'),
    [activeId, language, runtime, cwd, envSignature]
  )
  const runKey = useMemo(() => makeRunKey(activeTab.code), [makeRunKey, activeTab.code])

  useEffect(() => {
    let cancelled = false
    window.jssandbox
      .getAppInfo()
      .then((info) => {
        if (cancelled) return
        setAppInfo(info)
        setCwd((current) => current || info.cwd)
      })
      .catch((error) => console.error('Could not load app information', error))
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    setHasAiKey(false)
    window.jssandbox
      .hasApiKey(aiConfig.provider)
      .then((value) => {
        if (!cancelled) setHasAiKey(value)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [aiConfig.provider])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const listener = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    setSystemDark(media.matches)
    media.addEventListener?.('change', listener)
    return () => media.removeEventListener?.('change', listener)
  }, [])

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = effectiveTheme
  }, [effectiveTheme])

  const showToast = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    setToast({ text, tone })
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
      toastTimerRef.current = null
    }, 5200)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  const runEditorCommand = useCallback((command: EditorMenuCommand) => {
    const editor = window.__jssandboxMonaco?.editor.getEditors()[0]
    if (!editor) return
    editor.focus()
    editor.trigger('jssandbox-menu', EDITOR_MENU_COMMANDS[command], null)
  }, [])

  const handleToggleMagicComment = useCallback(() => {
    const monaco = window.__jssandboxMonaco
    const editor = monaco?.editor.getEditors()[0]
    const model = editor?.getModel()
    if (!monaco || !editor || !model) return

    editor.focus()
    const handled = new Set<number>()
    const edits = (editor.getSelections() ?? []).flatMap((selection) => {
      const line = selection.positionLineNumber
      if (handled.has(line)) return []
      handled.add(line)
      const content = model.getLineContent(line)
      const marker = content.match(/(^|\s)\/\/\?.*$/)
      if (marker) {
        const startColumn = content.length - marker[0].length + 1
        return [
          {
            range: new monaco.Range(line, startColumn, line, content.length + 1),
            text: ''
          }
        ]
      }
      const column = content.length + 1
      return [
        {
          range: new monaco.Range(line, column, line, column),
          text: content.trim() ? ' //?' : '//?'
        }
      ]
    })

    if (edits.length === 0) return
    editor.pushUndoStop()
    editor.executeEdits('jssandbox-magic-comment', edits)
    editor.pushUndoStop()
  }, [])

  const openLink = useCallback(
    async (url: string) => {
      try {
        await window.jssandbox.openExternal(url)
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), 'error')
      }
    },
    [showToast]
  )

  const handleOpenFile = useCallback(async () => {
    try {
      const file = await window.jssandbox.openFile()
      if (!file) return
      clear()
      lastRunKey.current = null
      addTab({
        name: file.name,
        code: file.content,
        language: languageFromPath(file.path),
        runtime: settings.defaultRuntime,
        preview: settings.defaultRuntime !== 'node',
        filePath: file.path
      })
      addRecentFile(file.path)
      showToast(`Opened ${file.name}`)
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    }
  }, [addRecentFile, addTab, clear, settings.defaultRuntime, showToast])

  const handleSaveFile = useCallback(
    async (saveAs = false) => {
      try {
        const result = await window.jssandbox.saveFile({
          path: saveAs ? undefined : activeTab.filePath,
          suggestedName: activeTab.filePath
            ? baseName(activeTab.filePath)
            : suggestedFileName(activeTab.name, activeTab.language),
          content: activeTab.code
        })
        if (!result) return
        updateActive({ filePath: result.path, name: result.name })
        addRecentFile(result.path)
        showToast(`Saved ${result.name}`)
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), 'error')
      }
    },
    [activeTab, addRecentFile, showToast, updateActive]
  )

  const nudgeFontSize = useCallback(
    (delta: number) => {
      updateSettings({ fontSize: clamp(settings.fontSize + delta, 10, 24) })
    },
    [settings.fontSize, updateSettings]
  )

  const copyDebugLog = useCallback(async () => {
    const lines = [
      `JsSandbox ${appInfo?.version ?? 'unknown'}`,
      `Tauri ${appInfo?.tauri ?? '?'} · Node.js ${appInfo?.node ?? '?'} · WebView ${appInfo?.webview ?? '?'}`,
      `Platform: ${appInfo?.platform ?? 'unknown'}`,
      `Theme: ${settings.theme} (${settings.themeMode}, showing ${effectiveTheme}) · Layout: ${settings.layout}`,
      `Working directory: ${cwd || '(not set)'}`,
      `Active tab: ${activeTab.name} · ${activeTab.language} · ${activeTab.runtime}`,
      `File: ${activeTab.filePath ?? '(unsaved)'}`,
      `Editor font: ${settings.fontFamily} ${settings.fontSize}px`
    ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      showToast('Debug log copied to clipboard.')
    } catch {
      showToast('Could not copy the debug log.', 'error')
    }
  }, [
    activeTab.filePath,
    activeTab.language,
    activeTab.name,
    activeTab.runtime,
    appInfo,
    cwd,
    effectiveTheme,
    settings.fontFamily,
    settings.fontSize,
    settings.layout,
    settings.theme,
    settings.themeMode,
    showToast
  ])

  const presentUpdate = useCallback((result: UpdateCheckResult) => {
    setAboutOpen(false)
    setSettingsOpen(false)
    setSnippetsOpen(false)
    setAssistantOpen(false)
    setUpdateInfo(result)
    updateInfoRef.current = result
    setUpdateError(null)
    setUpdateProgress(null)
    setUpdateInstalling(false)
    setUpdateOpen(true)
  }, [])

  const checkForUpdates = useCallback(
    async (options?: { manual?: boolean }): Promise<UpdateCheckResult | null> => {
      if (updateCheckBusyRef.current) return null
      updateCheckBusyRef.current = true
      try {
        const result = await window.jssandbox.checkUpdates(settings.updateFeed.trim() || undefined)
        setUpdateInfo(result)
        updateInfoRef.current = result

        if (result.newer && result.latestVersion) {
          if (options?.manual) {
            presentUpdate(result)
            return result
          }

          const skipped = readString('jssandbox:updateSkippedVersion', '')
          const remindAfter = Number(readString('jssandbox:updateRemindAfter', '0'))
          if (skipped === result.latestVersion) return result
          if (Number.isFinite(remindAfter) && remindAfter > Date.now()) return result

          presentUpdate(result)
          if (readString('jssandbox:updateNotifiedVersion', '') !== result.latestVersion) {
            try {
              const shown = await window.jssandbox.notifyUpdate({
                version: result.latestVersion,
                notes: result.notes,
                url: result.url,
                releaseUrl: result.releaseUrl
              })
              if (shown) {
                writeString('jssandbox:updateNotifiedVersion', result.latestVersion)
              }
            } catch (error) {
              console.error('Could not show the update notification', error)
            }
          }
          return result
        }

        if (options?.manual) showToast(result.message)
        return result
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (options?.manual) showToast(message, 'error')
        return null
      } finally {
        updateCheckBusyRef.current = false
      }
    },
    [presentUpdate, settings.updateFeed, showToast]
  )

  useEffect(() => {
    if (!appInfo || !settings.autoUpdates) {
      autoUpdateKeyRef.current = ''
      return
    }
    const key = appInfo.version
    if (autoUpdateKeyRef.current !== key) {
      autoUpdateKeyRef.current = key
      void checkForUpdates()
    }
    const timer = window.setInterval(() => {
      void checkForUpdates()
    }, AUTO_UPDATE_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [appInfo, settings.autoUpdates, checkForUpdates])

  useEffect(() => {
    return window.jssandbox.onUpdateDownloadProgress((progress) => {
      setUpdateProgress(progress)
    })
  }, [])

  useEffect(() => {
    return window.jssandbox.onUpdateNotificationClick(() => {
      const info = updateInfoRef.current
      if (info?.newer && info.latestVersion) {
        if (readString('jssandbox:updateSkippedVersion', '') === info.latestVersion) return
        presentUpdate(info)
      } else {
        void checkForUpdates({ manual: true })
      }
    })
  }, [checkForUpdates, presentUpdate])

  const handleRemindLater = useCallback(() => {
    const info = updateInfoRef.current
    if (info?.latestVersion) {
      writeString('jssandbox:updateRemindAfter', String(Date.now() + 24 * 60 * 60 * 1000))
    }
    setUpdateOpen(false)
    setUpdateError(null)
    setUpdateProgress(null)
  }, [])

  const handleSkipVersion = useCallback(() => {
    const info = updateInfoRef.current
    if (info?.latestVersion) {
      writeString('jssandbox:updateSkippedVersion', info.latestVersion)
    }
    setUpdateOpen(false)
    setUpdateError(null)
    setUpdateProgress(null)
  }, [])

  const handleDownloadUpdate = useCallback(async () => {
    const info = updateInfoRef.current
    if (!info?.url) {
      showToast('This update does not include a download URL.', 'error')
      return
    }
    if (updateInstalling) return

    if (!info.autoInstall) {
      try {
        await window.jssandbox.openExternal(info.url)
        setUpdateOpen(false)
        showToast(
          `Opening the JsSandbox ${info.latestVersion ?? 'update'} download in your browser.`
        )
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        setUpdateError(message)
        showToast(message, 'error')
      }
      return
    }

    setUpdateInstalling(true)
    setUpdateError(null)
    setUpdateProgress({ received: 0, total: 0, percent: 0 })
    try {
      const result = await window.jssandbox.downloadUpdate({
        url: info.url,
        sha256: info.sha256 ?? undefined
      })
      if (result.openedExternally) {
        setUpdateOpen(false)
        showToast(
          `Opening the JsSandbox ${info.latestVersion ?? 'update'} download in your browser.`
        )
      } else if (result.launched) {
        setUpdateOpen(false)
        showToast('The installer is opening. JsSandbox will close so it can update.')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setUpdateError(message)
      showToast(`Update download failed: ${message}`, 'error')
    } finally {
      setUpdateInstalling(false)
      setUpdateProgress(null)
    }
  }, [showToast, updateInstalling])

  const openAbout = useCallback((tab: AboutTab = 'jssandbox') => {
    setAboutTab(tab)
    setAboutOpen(true)
  }, [])

  const showUpdateFromSettings = useCallback(
    (result: UpdateCheckResult) => {
      presentUpdate(result)
    },
    [presentUpdate]
  )

  useEffect(() => {
    if (cwd) writeString('jssandbox:cwd', cwd)
  }, [cwd])

  useEffect(() => {
    writeString('jssandbox:split', String(Math.round(split)))
  }, [split])

  useEffect(() => {
    writeString('jssandbox:previewSplit', String(Math.round(previewSplit)))
  }, [previewSplit])

  useEffect(() => {
    if (skipTabClearRef.current) {
      skipTabClearRef.current = false
    } else {
      clear()
    }
    lastRunKey.current = null
    setCursor({ line: 1, column: 1 })
  }, [activeId, clear])

  useEffect(() => {
    if (crashRestoreAttemptedRef.current) return
    crashRestoreAttemptedRef.current = true
    const snapshot = readJson<CrashSnapshot | null>(CRASH_SESSION_KEY, null)
    if (!snapshot || snapshot.tabId !== activeTab.id || snapshot.code !== activeTab.code) return
    if (!Array.isArray(snapshot.entries) || !Array.isArray(snapshot.timeline)) return
    restoreSnapshot({
      entries: snapshot.entries,
      timeline: snapshot.timeline,
      state: snapshot.state === 'error' ? 'error' : snapshot.state === 'success' ? 'success' : 'idle',
      durationMs: typeof snapshot.durationMs === 'number' ? snapshot.durationMs : null,
      marker: snapshot.marker
    })
  }, [activeTab.code, activeTab.id, restoreSnapshot])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (state === 'idle' && entries.length === 0 && timeline.length === 0) {
        try {
          localStorage.removeItem(CRASH_SESSION_KEY)
        } catch {
          // Storage is optional.
        }
        return
      }
      writeJson(CRASH_SESSION_KEY, {
        tabId: activeTab.id,
        code: activeTab.code,
        entries,
        timeline,
        state,
        durationMs,
        marker,
        timestamp: Date.now()
      } satisfies CrashSnapshot)
    }, 180)
    return () => window.clearTimeout(timer)
  }, [activeTab.code, activeTab.id, durationMs, entries, marker, state, timeline])

  useEffect(() => {
    if (state !== 'success' && state !== 'error') return
    const meta = runMetaRef.current
    if (!meta || recordedRunRef.current === meta.id) return
    recordedRunRef.current = meta.id
    runMetaRef.current = null
    const status = state
    const duration = durationMs ?? 0
    const redactedEntries = redactEntries(entries, secretValues)
    const redactedTimeline = timeline.map((entry) => ({
      ...entry,
      text: entry.text ? redactText(entry.text, secretValues) : entry.text
    }))
    const baseRecord: Omit<RunRecord, 'id' | 'timestamp' | 'pinned' | 'packageHash'> = {
      code: meta.code,
      language: meta.language,
      runtime: meta.runtime,
      cwd: meta.cwd,
      envKeys: meta.envKeys,
      status,
      durationMs: duration,
      entries: redactedEntries,
      timeline: redactedTimeline
    }
    void window.jssandbox
      .workspacePreview(meta.cwd)
      .then((preview) => {
        const manifest = `${preview.packageJson ?? ''}\n${preview.packageLock ?? ''}`
        addRun({ ...baseRecord, packageHash: manifest.trim() ? simpleHash(manifest) : undefined })
      })
      .catch(() => {
        addRun(baseRecord)
      })
  }, [addRun, durationMs, entries, secretValues, state, timeline])

  const execute = useCallback(
    async (options?: { force?: boolean }) => {
      if (!cwd || !activeTab.code.trim()) return
      if (!options?.force && lastRunKey.current === runKey) return

      let codeToRun = activeTab.code
      if (settings.autoFormat) {
        try {
          codeToRun = await formatSnippet(codeToRun, activeTab.language, settings)
        } catch {
          // Formatting is best-effort; run the original code.
        }
      }

      lastRunKey.current = makeRunKey(codeToRun)
      if (codeToRun !== activeTab.code) updateActive({ code: codeToRun })
      runMetaRef.current = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        code: codeToRun,
        language: activeTab.language,
        runtime: activeTab.runtime,
        cwd,
        envKeys: Object.keys(envRecord).sort()
      }

      try {
        await run(
          {
            code: codeToRun,
            language: activeTab.language,
            cwd,
            runtime: activeTab.runtime,
            env: envRecord,
            showUndefined: settings.showUndefined,
            loopProtection: settings.loopProtection
          },
          {
            clearOnRun: settings.clearOnRun,
            autoLog: settings.autoLog,
            loopProtection: settings.loopProtection,
            showUndefined: settings.showUndefined,
            redactValues: secretValues
          }
        )
      } catch (error) {
        console.error('Could not run snippet', error)
        const message = error instanceof Error ? error.message : String(error)
        reportError('Run failed', message)
        showToast(message, 'error')
      }
    },
    [
      activeTab.code,
      activeTab.language,
      activeTab.runtime,
      cwd,
      envRecord,
      makeRunKey,
      reportError,
      run,
      runKey,
      secretValues,
      settings,
      showToast,
      updateActive
    ]
  )

  const executeRef = useRef(execute)
  useEffect(() => {
    executeRef.current = execute
  }, [execute])

  useEffect(() => {
    if (!settings.autoRun || !cwd || !activeTab.code.trim()) return
    if (lastRunKey.current === runKey) return

    const timer = window.setTimeout(() => {
      if (lastRunKey.current === runKey) return
      void executeRef.current({ force: true })
    }, 650)

    return () => window.clearTimeout(timer)
  }, [activeTab.code, cwd, runKey, settings.autoRun, settings.autoFormat])

  const openSettings = useCallback((section: SettingsSection) => {
    setSettingsSection(section)
    setSettingsOpen(true)
  }, [])

  const handleFormat = useCallback(async () => {
    if (!activeTab.code.trim()) return
    try {
      const formatted = await formatSnippet(activeTab.code, activeTab.language, settings)
      if (formatted !== activeTab.code) {
        updateActive({ code: formatted })
        lastRunKey.current = null
      }
    } catch (error) {
      console.error('Could not format code', error)
    }
  }, [activeTab.code, activeTab.language, settings, updateActive])

  const handleCloseTab = useCallback(
    (id: string) => {
      if (tabs.length <= 1) return
      const tab = tabs.find((entry) => entry.id === id)
      if (!settings.confirmClose || !tab?.code.trim()) {
        closeTab(id)
        return
      }
      void confirmDialog(`Close "${tab.name}"?`, {
        title: 'JsSandbox',
        kind: 'warning'
      })
        .then((confirmed) => {
          if (confirmed) closeTab(id)
        })
        .catch(() => undefined)
    },
    [tabs, settings.confirmClose, closeTab]
  )

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (
        settingsOpen ||
        snippetsOpen ||
        aboutOpen ||
        updateOpen ||
        runsOpen ||
        capsuleOpen ||
        pendingCapsule !== null ||
        paletteOpen ||
        quickOpenOpen
      ) {
        return
      }

      const modifier = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      const target = event.target as HTMLElement | null
      const inEditor = !!target?.closest('.monaco-editor')
      const inAssistant = !!target?.closest('.assistant-drawer')
      const consume = () => {
        event.preventDefault()
        event.stopPropagation()
      }

      if (event.key === 'F11') {
        consume()
        void window.jssandbox.menuAction('toggleFullScreen')
        return
      }

      if (!modifier) {
        if (event.key === 'F1') {
          consume()
          setPaletteOpen(true)
          return
        }
        if (event.altKey && event.shiftKey && key === 'f') {
          consume()
          void handleFormat()
          return
        }
        if (event.key === 'Escape' && assistantOpen) {
          consume()
          setAssistantOpen(false)
        }
        return
      }

      if (event.shiftKey && key === 'p') {
        consume()
        setPaletteOpen(true)
        return
      }

      if (!event.shiftKey && key === 'p') {
        consume()
        setQuickOpenOpen(true)
        return
      }

      if (event.shiftKey && key === 'h') {
        consume()
        setRunsOpen(true)
        return
      }

      if (event.key === 'Enter' && !event.shiftKey && !inEditor && !inAssistant) {
        consume()
        void executeRef.current({ force: true })
        return
      }

      if (event.shiftKey && key === 'r') {
        consume()
        void cancel()
        return
      }

      if (!event.shiftKey && key === 'r') {
        consume()
        void executeRef.current({ force: true })
        return
      }

      if (event.shiftKey && key === 't') {
        consume()
        reopenClosedTab()
        return
      }

      if (!event.shiftKey && key === 't' && !inAssistant) {
        consume()
        addTab()
        return
      }

      if (event.shiftKey && key === 's') {
        consume()
        void handleSaveFile(true)
        return
      }

      if (!event.shiftKey && key === 's') {
        consume()
        void handleSaveFile(false)
        return
      }

      if (!event.shiftKey && key === 'o') {
        consume()
        void handleOpenFile()
        return
      }

      if (!event.shiftKey && key === 'w') {
        consume()
        handleCloseTab(activeId)
        return
      }

      if (!event.shiftKey && key === 'b') {
        consume()
        setSnippetsOpen(true)
        return
      }

      if (!event.shiftKey && key === 'i') {
        consume()
        openSettings('packages')
        return
      }

      if (!event.shiftKey && key === 'm') {
        consume()
        void window.jssandbox.menuAction('minimize')
        return
      }

      if (event.key === ',') {
        consume()
        openSettings('general')
        return
      }

      if (!event.shiftKey && event.key === '0') {
        consume()
        updateSettings({ fontSize: DEFAULT_SETTINGS.fontSize })
        return
      }

      if (!event.shiftKey && (event.key === '=' || event.key === '+')) {
        consume()
        nudgeFontSize(1)
        return
      }

      if (!event.shiftKey && event.key === '-') {
        consume()
        nudgeFontSize(-1)
        return
      }

      if (event.shiftKey && key === 'k') {
        consume()
        clear()
        return
      }

      if (event.altKey && event.code === 'Slash') {
        consume()
        if (event.shiftKey) handleToggleMagicComment()
        else runEditorCommand('toggleBlockComment')
        return
      }

      if (event.altKey && key === 'f') {
        consume()
        runEditorCommand('replace')
      }
    }

    window.addEventListener('keydown', listener, true)
    return () => window.removeEventListener('keydown', listener, true)
  }, [
    activeId,
    addTab,
    aboutOpen,
    assistantOpen,
    cancel,
    capsuleOpen,
    clear,
    handleCloseTab,
    handleFormat,
    handleOpenFile,
    handleSaveFile,
    handleToggleMagicComment,
    nudgeFontSize,
    openSettings,
    paletteOpen,
    pendingCapsule,
    quickOpenOpen,
    reopenClosedTab,
    runEditorCommand,
    runsOpen,
    settingsOpen,
    snippetsOpen,
    updateOpen,
    updateSettings
  ])

  const handlePickDirectory = useCallback(async () => {
    try {
      const directory = await window.jssandbox.pickDirectory()
      if (directory) {
        clear()
        lastRunKey.current = null
        setCwd(directory)
      }
    } catch (error) {
      console.error('Could not choose a directory', error)
    }
  }, [clear])

  const handleCursor = useCallback((position: { line: number; column: number }) => {
    setCursor(position)
  }, [])

  const handleLanguageChange = (nextLanguage: Language) => {
    if (nextLanguage === activeTab.language) return
    clear()
    lastRunKey.current = null
    updateActive({ language: nextLanguage })
  }

  const handleRuntimeChange = (nextRuntime: Runtime) => {
    if (nextRuntime === activeTab.runtime) return
    clear()
    lastRunKey.current = null
    updateActive({
      runtime: nextRuntime,
      preview: nextRuntime !== 'node'
    })
  }

  const handleEditorSplitterPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const workspace = workspaceRef.current
    if (!workspace) return

    const vertical = settings.layout === 'vertical'
    const bounds = workspace.getBoundingClientRect()
    const onMove = (moveEvent: PointerEvent) => {
      const ratio = vertical
        ? (moveEvent.clientY - bounds.top) / bounds.height
        : (moveEvent.clientX - bounds.left) / bounds.width
      setSplit(clamp(ratio * 100, 34, 76))
    }
    const onUp = () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.body.classList.remove('resizing', 'resizing-row')
    }
    document.body.classList.add(vertical ? 'resizing-row' : 'resizing')
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }

  const handlePreviewSplitterPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const body = outputBodyRef.current
    if (!body) return

    const bounds = body.getBoundingClientRect()
    const onMove = (moveEvent: PointerEvent) => {
      setPreviewSplit(clamp(((bounds.bottom - moveEvent.clientY) / bounds.height) * 100, 22, 78))
    }
    const onUp = () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.body.classList.remove('resizing-row')
    }
    document.body.classList.add('resizing-row')
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }

  const readEditorDiagnostics = useCallback(() => {
    const lines: string[] = []
    const monaco = window.__jssandboxMonaco
    const model = monaco?.editor.getEditors()[0]?.getModel()

    if (monaco && model) {
      const markers = monaco.editor
        .getModelMarkers({ resource: model.uri })
        .filter(
          (entry) =>
            entry.severity === monaco.MarkerSeverity.Error ||
            entry.severity === monaco.MarkerSeverity.Warning
        )
        .filter((entry) => entry.owner !== 'jssandbox')
        .filter((entry) => !IGNORED_INLINE_CODES.has(markerCode(entry)))
        .slice(0, 30)

      for (const entry of markers) {
        const code = markerCode(entry)
        const severity =
          entry.severity === monaco.MarkerSeverity.Error ? 'error' : 'warning'
        lines.push(
          `${entry.startLineNumber}:${entry.startColumn} ${severity}${code ? ` ${code}` : ''}: ${entry.message}`
        )
      }
    }

    for (const entry of entries
      .filter((item) => item.kind === 'error' || item.kind === 'warn')
      .slice(-8)) {
      lines.push(
        `${entry.kind === 'error' ? 'console error' : 'console warning'}: ${
          entry.title ? `${entry.title}: ` : ''
        }${entry.text}`
      )
    }

    if (marker) {
      lines.push(
        `runtime error at line ${marker.line}, column ${marker.column}: ${marker.message}`
      )
    }

    return lines.join('\n')
  }, [entries, marker])

  const handleInsertAiCode = (
    code: string,
    mode: 'replace' | 'append',
    tabId?: string
  ) => {
    const target = tabs.find((entry) => entry.id === tabId) ?? activeTab
    const next =
      mode === 'replace'
        ? code
        : target.code.trim()
          ? `${target.code.replace(/\s+$/, '')}\n\n${code}\n`
          : `${code}\n`
    setAiUndo({ tabId: target.id, code: target.code, name: target.name })
    updateTab(target.id, { code: next })
    showToast(
      mode === 'replace'
        ? `AI updated ${target.name}.`
        : `AI code appended to ${target.name}.`
    )
  }

  const handleUndoAiEdit = useCallback(() => {
    if (!aiUndo) return
    const exists = tabs.some((entry) => entry.id === aiUndo.tabId)
    if (!exists) {
      setAiUndo(null)
      showToast('That tab is no longer open.', 'error')
      return
    }
    updateTab(aiUndo.tabId, { code: aiUndo.code })
    setAiUndo(null)
    showToast(`Restored ${aiUndo.name} to its previous code.`)
  }, [aiUndo, showToast, tabs, updateTab])

  const handleJumpToLine = useCallback((line: number) => {
    const monaco = window.__jssandboxMonaco
    const editor = monaco?.editor.getEditors()[0]
    if (!editor) return
    const target = Math.max(1, line)
    editor.revealLineInCenter(target)
    editor.setPosition({ lineNumber: target, column: 1 })
    editor.focus()
  }, [])

  const handleRestoreRun = useCallback(
    (record: RunRecord) => {
      updateActive({
        code: record.code,
        language: record.language,
        runtime: record.runtime,
        preview: record.runtime !== 'node'
      })
      restoreSnapshot({
        entries: record.entries,
        timeline: record.timeline,
        state: record.status,
        durationMs: record.durationMs,
        marker: null
      })
      lastRunKey.current = null
      showToast('Restored code and output from run history.')
    },
    [restoreSnapshot, showToast, updateActive]
  )

  const handleCopySummary = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text)
        showToast('Diff summary copied.')
      } catch {
        showToast('Could not copy the diff summary.', 'error')
      }
    },
    [showToast]
  )

  const openRecentFile = useCallback(
    async (path: string) => {
      try {
        const file = await window.jssandbox.readFilePath(path)
        clear()
        lastRunKey.current = null
        addTab({
          name: file.name,
          code: file.content,
          language: languageFromPath(file.path),
          runtime: settings.defaultRuntime,
          preview: settings.defaultRuntime !== 'node',
          filePath: file.path
        })
        addRecentFile(file.path)
        showToast(`Opened ${file.name}`)
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), 'error')
      }
    },
    [addRecentFile, addTab, clear, settings.defaultRuntime, showToast]
  )

  const openBugCapsuleExport = useCallback(async () => {
    try {
      const preview = await window.jssandbox.workspacePreview(cwd).catch(
        () => ({}) as WorkspacePreview
      )
      const latest = runs[0] ?? null
      const capsuleEntries = redactEntries(latest ? latest.entries : entries, allEnvValues)
      const capsuleTimeline = (latest ? latest.timeline : timeline).map((entry) => ({
        ...entry,
        text: entry.text ? redactText(entry.text, allEnvValues) : entry.text
      }))
      const status = latest
        ? latest.status
        : state === 'error'
          ? 'error'
          : state === 'success'
            ? 'success'
            : null
      const capsule: Omit<BugCapsule, 'notes'> = {
        format: 'jssandbox-capsule',
        version: 1,
        createdAt: new Date().toISOString(),
        app: {
          version: appInfo?.version ?? 'unknown',
          tauri: appInfo?.tauri ?? 'unknown',
          node: appInfo?.node ?? 'unknown',
          webview: appInfo?.webview ?? 'unknown',
          platform: appInfo?.platform ?? 'unknown'
        },
        code: redactText(latest ? latest.code : activeTab.code, allEnvValues),
        language: latest?.language ?? activeTab.language,
        runtime: latest?.runtime ?? activeTab.runtime,
        cwd: latest?.cwd ?? cwd,
        settings: {
          theme: settings.theme,
          themeMode: settings.themeMode,
          defaultRuntime: settings.defaultRuntime,
          defaultLanguage: settings.defaultLanguage,
          autoRun: settings.autoRun,
          showUndefined: settings.showUndefined,
          loopProtection: settings.loopProtection
        },
        workspace:
          preview.packageJson || preview.packageLock || preview.packageManager
            ? {
                packageManager: preview.packageManager,
                packageJson: preview.packageJson,
                packageLock: preview.packageLock
              }
            : undefined,
        environment: Object.fromEntries(
          envVars
            .filter((entry) => entry.key.trim())
            .map((entry) => [entry.key.trim(), REDACTED])
        ),
        run:
          status !== null
            ? {
                timestamp: latest?.timestamp ?? Date.now(),
                status,
                durationMs: latest?.durationMs ?? durationMs ?? 0,
                entries: capsuleEntries,
                timeline: capsuleTimeline
              }
            : undefined
      }
      setCapsuleBase(capsule)
      setCapsuleOpen(true)
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    }
  }, [
    activeTab.code,
    activeTab.language,
    activeTab.runtime,
    allEnvValues,
    appInfo,
    cwd,
    durationMs,
    entries,
    envVars,
    runs,
    settings,
    showToast,
    state,
    timeline
  ])

  const handleExportCapsule = useCallback(
    async (notes: string) => {
      if (!capsuleBase) return
      try {
        const result = await window.jssandbox.saveFile({
          suggestedName: `JsSandbox-${appInfo?.version ?? '3.0.0'}-capsule.jssandbox`,
          content: JSON.stringify({ ...capsuleBase, notes }, null, 2)
        })
        if (!result) return
        setCapsuleOpen(false)
        addRecentFile(result.path)
        showToast(`Saved bug capsule ${result.name}.`)
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), 'error')
      }
    },
    [addRecentFile, appInfo?.version, capsuleBase, showToast]
  )

  const handleImportCapsule = useCallback(async () => {
    try {
      const file = await window.jssandbox.openFile()
      if (!file) return
      const capsule = parseBugCapsule(file.content)
      if (!capsule) {
        showToast('That file is not a valid JsSandbox bug capsule.', 'error')
        return
      }
      setPendingCapsule({ capsule, path: file.path, name: file.name })
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    }
  }, [showToast])

  const openCapsule = useCallback(
    (replay: boolean) => {
      if (!pendingCapsule) return
      const { capsule, path, name } = pendingCapsule
      clear()
      lastRunKey.current = null
      skipTabClearRef.current = true
      addTab({
        name:
          capsule.notes.trim().slice(0, 48) ||
          name.replace(/\.jssandbox$/i, '') ||
          'Bug capsule',
        code: capsule.code,
        language: capsule.language,
        runtime: capsule.runtime,
        preview: capsule.runtime !== 'node'
      })
      if (path) addRecentFile(path)
      if (!replay && capsule.run) {
        restoreSnapshot({
          entries: capsule.run.entries,
          timeline: capsule.run.timeline,
          state: capsule.run.status,
          durationMs: capsule.run.durationMs,
          marker: null
        })
      }
      setPendingCapsule(null)
      if (replay) {
        showToast(`Imported ${name} — replaying the run…`)
        window.setTimeout(() => {
          void executeRef.current({ force: true })
        }, 90)
      } else {
        showToast(
          capsule.run
            ? `Imported bug capsule from ${name} with its recorded output.`
            : `Imported bug capsule from ${name}.`
        )
      }
    },
    [addRecentFile, addTab, clear, pendingCapsule, restoreSnapshot, showToast]
  )

  const handleExportHtml = useCallback(async () => {
    if (!activeTab.code.trim()) {
      showToast('Nothing to export yet.', 'error')
      return
    }
    try {
      const compiled = await window.jssandbox.compile({
        code: activeTab.code,
        language: activeTab.language,
        cwd,
        runtime: 'browser'
      })
      if (!compiled.ok || !compiled.code) {
        showToast(compiled.error?.text ?? 'Could not compile this snippet for export.', 'error')
        return
      }
      const html = buildStandaloneHtml({
        title: activeTab.name,
        source: activeTab.code,
        compiledCode: compiled.code
      })
      const base =
        baseName(activeTab.filePath || activeTab.name).replace(/\.[^.]+$/, '') || 'JsSandbox'
      const result = await window.jssandbox.saveFile({
        suggestedName: `${base}.html`,
        content: html
      })
      if (!result) return
      addRecentFile(result.path)
      showToast(`Exported ${result.name}.`)
      void window.jssandbox.revealPath(result.path).catch(() => undefined)
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    }
  }, [activeTab, addRecentFile, cwd, showToast])

  const menuProps = {
    isMac: !!isMac,
    currentTheme: settings.theme,
    themeMode: settings.themeMode,
    layout: settings.layout,
    activityBarVisible: settings.showActivityBar,
    statusBarVisible: settings.showStatusBar,
    canReopenTab,
    actions: {
      newTab: () => addTab(),
      reopenClosedTab,
      openFile: () => void handleOpenFile(),
      saveFile: () => void handleSaveFile(false),
      saveFileAs: () => void handleSaveFile(true),
      openSettings: () => openSettings('general'),
      closeTab: () => handleCloseTab(activeId),
      exit: () => void window.jssandbox.menuAction('quit'),

      undo: () => runEditorCommand('undo'),
      redo: () => runEditorCommand('redo'),
      cut: () => runEditorCommand('cut'),
      copy: () => runEditorCommand('copy'),
      paste: () => runEditorCommand('paste'),
      selectAll: () => runEditorCommand('selectAll'),
      clear,
      find: () => runEditorCommand('find'),
      replace: () => runEditorCommand('replace'),
      toggleLineComment: () => runEditorCommand('toggleLineComment'),
      toggleBlockComment: () => runEditorCommand('toggleBlockComment'),
      toggleMagicComment: handleToggleMagicComment,

      run: () => void execute({ force: true }),
      stop: () => void cancel(),
      pickDirectory: () => void handlePickDirectory(),
      format: () => void handleFormat(),
      createSnippet: () => setSnippetsOpen(true),

      openPackages: () => openSettings('packages'),
      openEnvironment: () => openSettings('environment'),
      openSnippets: () => setSnippetsOpen(true),
      openPalette: () => setPaletteOpen(true),
      openQuickOpen: () => setQuickOpenOpen(true),
      openRuns: () => setRunsOpen(true),
      exportCapsule: () => void openBugCapsuleExport(),
      importCapsule: () => void handleImportCapsule(),
      exportHtml: () => void handleExportHtml(),
      toggleTimeline: () => setTimelineView((value) => !value),

      actualSize: () => updateSettings({ fontSize: DEFAULT_SETTINGS.fontSize }),
      increaseFontSize: () => nudgeFontSize(1),
      decreaseFontSize: () => nudgeFontSize(-1),
      toggleFullScreen: () => void window.jssandbox.menuAction('toggleFullScreen'),
      toggleActivityBar: () =>
        updateSettings({ showActivityBar: !settings.showActivityBar }),
      toggleStatusBar: () => updateSettings({ showStatusBar: !settings.showStatusBar }),
      setLayout: (layout: WorkspaceLayout) => updateSettings({ layout }),

      setTheme: (theme: ThemeId) =>
        updateSettings({
          theme,
          themeMode: isLightTheme(theme) ? 'light' : 'dark'
        }),
      setThemeMode: (mode: ThemeMode) => {
        if (mode === 'light') {
          updateSettings({
            themeMode: mode,
            theme: isLightTheme(settings.theme) ? settings.theme : 'jssandbox-light'
          })
        } else if (mode === 'dark') {
          updateSettings({
            themeMode: mode,
            theme: isLightTheme(settings.theme) ? 'jssandbox-dark' : settings.theme
          })
        } else {
          updateSettings({ themeMode: mode })
        }
      },

      editTabTitle: () => setRenameSignal((value) => value + 1),
      minimize: () => void window.jssandbox.menuAction('minimize'),
      bringToFront: () => void window.jssandbox.menuAction('bringToFront'),

      whatsNew: () => void openLink(PROJECT_RELEASES_URL),
      documentation: () => void openLink(PROJECT_DOCS_URL),
      reportIssue: () => void openLink(PROJECT_ISSUES_URL),
      openTwitter: () => void openLink(PROJECT_TWITTER_URL),
      sponsor: () => void openLink(PROJECT_SPONSOR_URL),
      copyDebugLog: () => void copyDebugLog(),
      checkForUpdates: () => void checkForUpdates({ manual: true }),
      about: () => openAbout('jssandbox')
    }
  }

  const modifier = isMac ? '⌘' : 'Ctrl'
  const paletteCommands: PaletteCommand[] = [
    {
      id: 'run',
      title: 'Run snippet',
      group: 'Run',
      shortcut: `${modifier}+Enter`,
      run: () => void execute({ force: true })
    },
    {
      id: 'stop',
      title: 'Stop running snippet',
      group: 'Run',
      shortcut: `${modifier}+Shift+R`,
      run: () => void cancel()
    },
    {
      id: 'clear',
      title: 'Clear output',
      group: 'Run',
      shortcut: `${modifier}+Shift+K`,
      run: clear
    },
    {
      id: 'new-tab',
      title: 'New tab',
      group: 'File',
      shortcut: `${modifier}+T`,
      run: () => addTab()
    },
    {
      id: 'open-file',
      title: 'Open file',
      group: 'File',
      shortcut: `${modifier}+O`,
      run: () => void handleOpenFile()
    },
    {
      id: 'save',
      title: 'Save',
      group: 'File',
      shortcut: `${modifier}+S`,
      run: () => void handleSaveFile(false)
    },
    {
      id: 'save-as',
      title: 'Save as',
      group: 'File',
      shortcut: `${modifier}+Shift+S`,
      run: () => void handleSaveFile(true)
    },
    {
      id: 'format',
      title: 'Format code',
      group: 'Edit',
      shortcut: 'Alt+Shift+F',
      run: () => void handleFormat()
    },
    {
      id: 'quick-open',
      title: 'Quick open tab, file or snippet',
      group: 'Navigate',
      shortcut: `${modifier}+P`,
      run: () => setQuickOpenOpen(true)
    },
    {
      id: 'runs',
      title: 'Open run history and diff',
      group: 'Run',
      shortcut: `${modifier}+Shift+H`,
      run: () => setRunsOpen(true)
    },
    {
      id: 'timeline',
      title: 'Toggle expression timeline',
      group: 'View',
      run: () => setTimelineView((value) => !value)
    },
    {
      id: 'assistant',
      title: 'Toggle AI assistant',
      group: 'View',
      run: () => setAssistantOpen((value) => !value)
    },
    {
      id: 'snippets',
      title: 'Open snippet library',
      group: 'Tools',
      shortcut: `${modifier}+B`,
      run: () => setSnippetsOpen(true)
    },
    {
      id: 'packages',
      title: 'Open npm packages',
      group: 'Tools',
      shortcut: `${modifier}+I`,
      run: () => openSettings('packages')
    },
    {
      id: 'environment',
      title: 'Open environment variables',
      group: 'Tools',
      run: () => openSettings('environment')
    },
    {
      id: 'export-capsule',
      title: 'Export bug capsule',
      group: 'Share',
      run: () => void openBugCapsuleExport()
    },
    {
      id: 'import-capsule',
      title: 'Import bug capsule',
      group: 'Share',
      run: () => void handleImportCapsule()
    },
    {
      id: 'export-html',
      title: 'Export standalone HTML',
      group: 'Share',
      run: () => void handleExportHtml()
    },
    ...(['general', 'editor', 'formatting', 'appearance', 'environment', 'packages', 'ai', 'advanced'] as SettingsSection[]).map(
      (section) => ({
        id: `settings-${section}`,
        title: `Open settings: ${section}`,
        group: 'Settings',
        run: () => openSettings(section)
      })
    ),
    ...snippets.map((snippet) => ({
      id: `snippet-open-${snippet.id}`,
      title: `Open snippet: ${snippet.name}`,
      group: 'Snippets',
      keywords: `${snippet.language} ${snippet.runtime} ${snippet.code.slice(0, 120)}`,
      run: () => openSnippet(snippet)
    })),
    ...THEMES.map((theme) => ({
      id: `theme-${theme.id}`,
      title: `Theme: ${theme.label}`,
      group: 'Appearance',
      keywords: theme.description,
      run: () =>
        updateSettings({
          theme: theme.id,
          themeMode: isLightTheme(theme.id) ? 'light' : 'dark'
        })
    })),
    {
      id: 'fullscreen',
      title: 'Toggle full screen',
      group: 'View',
      shortcut: 'F11',
      run: () => void window.jssandbox.menuAction('toggleFullScreen')
    },
    {
      id: 'about',
      title: 'About JsSandbox',
      group: 'Help',
      run: () => openAbout('jssandbox')
    }
  ]

  const quickOpenItems: QuickOpenItem[] = [
    ...tabs.map<QuickOpenItem>((tab) => ({
      id: `tab:${tab.id}`,
      kind: 'tab',
      title: tab.name,
      detail: `${tab.runtime}${tab.filePath ? ` · ${tab.filePath}` : ''}`,
      run: () => selectTab(tab.id)
    })),
    ...snippets.map<QuickOpenItem>((snippet) => ({
      id: `snippet:${snippet.id}`,
      kind: 'snippet',
      title: snippet.name,
      detail: `${snippet.language} · ${snippet.runtime}`,
      run: () => openSnippet(snippet)
    })),
    ...recentFiles.map<QuickOpenItem>((path) => ({
      id: `file:${path}`,
      kind: 'file',
      title: baseName(path),
      detail: path,
      run: () => void openRecentFile(path)
    })),
    {
      id: 'action:open-file',
      kind: 'action',
      title: 'Open file…',
      detail: 'Browse disk',
      run: () => void handleOpenFile()
    },
    {
      id: 'action:snippets',
      kind: 'action',
      title: 'Browse snippets…',
      detail: 'Snippet library',
      run: () => setSnippetsOpen(true)
    }
  ]

  const showTabStrip = tabs.length > 1 || settings.showTabBarSingle

  return (
    <div className={`app ${settings.showStatusBar ? '' : 'no-statusbar'}`}>
      <Toolbar
        autoRun={settings.autoRun}
        cwd={cwd}
        isMac={isMac}
        running={state === 'running'}
        assistantOpen={assistantOpen}
        menu={menuProps}
        onAutoRunChange={(autoRun) => updateSettings({ autoRun })}
        onPickDirectory={() => void handlePickDirectory()}
        onRun={() => void execute({ force: true })}
        onStop={() => void cancel()}
        onToggleAssistant={() => setAssistantOpen((open) => !open)}
        onNewTab={() => addTab()}
      />

      <div className="workspace-shell">
        {settings.showActivityBar && (
          <ActivityBar
            isMac={!!isMac}
            onNewTab={() => addTab()}
            onSnippets={() => setSnippetsOpen(true)}
            onRuns={() => setRunsOpen(true)}
            onPackages={() => openSettings('packages')}
            onSettings={() => openSettings('general')}
            onAbout={() => openAbout('jssandbox')}
          />
        )}

        <main
          className={`workspace ${settings.layout === 'vertical' ? 'is-vertical' : ''}`}
          ref={workspaceRef}
        >
          <section className="editor-panel" style={{ flexBasis: `${split}%` }}>
            {showTabStrip && (
              <TabStrip
                tabs={tabs}
                activeId={activeId}
                isMac={!!isMac}
                languageLabel={LANGUAGE_LABELS[language]}
                runtime={runtime}
                renameSignal={renameSignal}
                onSelect={selectTab}
                onAdd={() => addTab()}
                onClose={handleCloseTab}
                onRename={renameTab}
              />
            )}
            <EditorPane
              tabId={activeTab.id}
              code={activeTab.code}
              language={language}
              theme={effectiveTheme}
              settings={settings}
              marker={marker}
              onChange={(code) => updateActive({ code })}
              onRun={() => void execute({ force: true })}
              onCursor={handleCursor}
            />
          </section>

          <div
            className="splitter"
            role="separator"
            aria-orientation={settings.layout === 'vertical' ? 'horizontal' : 'vertical'}
            aria-label="Resize editor and output"
            onPointerDown={handleEditorSplitterPointerDown}
            onDoubleClick={() => setSplit(61)}
          >
            <span />
          </div>

          <section className="console-panel">
            <div className="panel-head">
              <span className="panel-title">Console</span>
              <div className="panel-head-actions">
                <span className="console-count">
                  {entries.length === 0
                    ? 'output'
                    : `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`}
                </span>
                <button
                  type="button"
                  className={`preview-toggle ${previewVisible ? 'is-on' : ''}`}
                  onClick={() => updateActive({ preview: !activeTab.preview })}
                  disabled={runtime === 'node'}
                  title={
                    runtime === 'node'
                      ? 'Switch the runtime to Browser or Browser & Node.js to use the preview'
                      : previewVisible
                        ? 'Hide preview'
                        : 'Show preview'
                  }
                >
                  <GlobeIcon />
                  Preview
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={clear}
                  title="Clear output and stop the current run"
                  aria-label="Clear output"
                >
                  <TrashIcon />
                </button>
              </div>
            </div>

            <div className="output-body" ref={outputBodyRef}>
              <ConsolePane
                entries={entries}
                timeline={timeline}
                isMac={isMac}
                running={state === 'running'}
                runtime={runtime}
                timelineView={timelineView}
                onToggleTimeline={() => setTimelineView((value) => !value)}
                onJumpToLine={handleJumpToLine}
                onRemoveEntries={removeEntries}
              />

              {runtime === 'browser' && (
                <>
                  {previewVisible && (
                    <div
                      className="h-splitter"
                      role="separator"
                      aria-orientation="horizontal"
                      aria-label="Resize console and preview"
                      onPointerDown={handlePreviewSplitterPointerDown}
                      onDoubleClick={() => setPreviewSplit(45)}
                    >
                      <span />
                    </div>
                  )}
                  <div
                    className={`preview-pane ${previewVisible ? '' : 'is-hidden'}`}
                    style={previewVisible ? { flexBasis: `${previewSplit}%` } : undefined}
                  >
                    <div className="preview-head">
                      <span className="preview-title">
                        <GlobeIcon />
                        Web view
                      </span>
                      <span className="preview-subtitle">Sandboxed browser</span>
                      {previewVisible && (
                        <button
                          type="button"
                          className="ghost-button tiny"
                          onClick={() => updateActive({ preview: false })}
                        >
                          Hide
                        </button>
                      )}
                    </div>
                    <iframe
                      className="preview-frame"
                      title="Browser preview"
                      src={`./webview.html?token=${previewToken}`}
                      sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads allow-pointer-lock"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                </>
              )}

              {runtime === 'hybrid' && previewVisible && (
                <>
                  <div
                    className="h-splitter"
                    role="separator"
                    aria-orientation="horizontal"
                    aria-label="Resize console and hybrid preview"
                    onPointerDown={handlePreviewSplitterPointerDown}
                    onDoubleClick={() => setPreviewSplit(45)}
                  >
                    <span />
                  </div>
                  <div
                    className="preview-pane"
                    style={{ flexBasis: `${previewSplit}%` }}
                  >
                    <div className="preview-head">
                      <span className="preview-title">
                        <GlobeIcon />
                        Hybrid preview
                      </span>
                      <span className="preview-subtitle">Live DOM snapshot</span>
                      <button
                        type="button"
                        className="ghost-button tiny"
                        onClick={() => updateActive({ preview: false })}
                      >
                        Hide
                      </button>
                    </div>
                    <iframe
                      className="preview-frame"
                      title="Hybrid DOM preview"
                      srcDoc={hybridHtml || HYBRID_PLACEHOLDER}
                      sandbox=""
                    />
                  </div>
                </>
              )}
            </div>
          </section>
        </main>
      </div>

      {settings.showStatusBar && (
        <StatusBar
          appInfo={appInfo}
          cwd={cwd}
          cursor={cursor}
          durationMs={durationMs}
          state={state}
          runtime={runtime}
          language={language}
          envCount={envCount}
          typePackages={packageTypes.packages}
          typeMissing={packageTypes.missing}
          typeTruncated={packageTypes.truncated}
          typeLoading={packageTypes.loading}
          typeError={packageTypes.error}
          onRuntimeChange={handleRuntimeChange}
          onLanguageChange={handleLanguageChange}
          onPickDirectory={() => void handlePickDirectory()}
          onShowTypes={() => openSettings('packages')}
        />
      )}

      <SnippetLibrary
        open={snippetsOpen}
        activeTab={activeTab}
        snippets={snippets}
        onClose={() => setSnippetsOpen(false)}
        onSave={saveSnippet}
        onOpenSnippet={openSnippet}
        onDeleteSnippet={deleteSnippet}
      />

      <SettingsDialog
        open={settingsOpen}
        initialSection={settingsSection}
        settings={settings}
        envVars={envVars}
        aiConfig={aiConfig}
        hasAiKey={hasAiKey}
        effectiveTheme={effectiveTheme}
        cwd={cwd}
        missingTypes={packageTypes.missing}
        onClose={() => setSettingsOpen(false)}
        onSettingsChange={updateSettings}
        onAddEnv={addEnv}
        onUpdateEnv={updateEnv}
        onRemoveEnv={removeEnv}
        onAiConfigChange={updateAiConfig}
        onAiKeyStatusChange={setHasAiKey}
        onPackagesChanged={() => setPackagesVersion((version) => version + 1)}
        onShowUpdate={showUpdateFromSettings}
      />

      <AssistantPanel
        open={assistantOpen}
        tab={activeTab}
        config={aiConfig}
        hasKey={aiReady}
        canUndo={!!aiUndo}
        onClose={() => setAssistantOpen(false)}
        onOpenSettings={() => openSettings('ai')}
        onInsert={handleInsertAiCode}
        onUndo={handleUndoAiEdit}
        getDiagnostics={readEditorDiagnostics}
      />

      <AboutDialog
        open={aboutOpen}
        initialTab={aboutTab}
        appInfo={appInfo}
        onClose={() => setAboutOpen(false)}
      />

      <UpdatePrompt
        open={updateOpen}
        update={updateInfo}
        installing={updateInstalling}
        progress={updateProgress}
        error={updateError}
        onRemind={handleRemindLater}
        onSkip={handleSkipVersion}
        onUpdate={handleDownloadUpdate}
      />

      <RunsPanel
        open={runsOpen}
        runs={runs}
        currentCode={activeTab.code}
        onClose={() => setRunsOpen(false)}
        onRestore={handleRestoreRun}
        onTogglePin={togglePin}
        onDelete={removeRun}
        onClear={clearRuns}
        onCopySummary={(text) => void handleCopySummary(text)}
      />

      <BugCapsuleDialog
        open={capsuleOpen}
        capsule={capsuleBase}
        onClose={() => setCapsuleOpen(false)}
        onExport={(notes) => void handleExportCapsule(notes)}
      />

      <CapsuleImportDialog
        open={pendingCapsule !== null}
        capsule={pendingCapsule?.capsule ?? null}
        fileName={pendingCapsule?.name ?? ''}
        onClose={() => setPendingCapsule(null)}
        onOpenOnly={() => openCapsule(false)}
        onReplay={() => openCapsule(true)}
      />

      <CommandPalette
        open={paletteOpen}
        commands={paletteCommands}
        onClose={() => setPaletteOpen(false)}
      />

      <QuickOpen
        open={quickOpenOpen}
        items={quickOpenItems}
        onClose={() => setQuickOpenOpen(false)}
      />

      {toast && (
        <div className={`app-toast ${toast.tone === 'error' ? 'is-error' : ''}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  )
}
