import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Language, Runtime } from '../../../shared/types'
import type { Snippet, Tab } from '../types'
import { DEFAULT_CODE } from '../types'
import { newId, readJson, writeJson } from '../lib/storage'

const TABS_KEY = 'jssandbox:tabs.v2'
const LEGACY_CODE_KEY = 'jssandbox:code'
const LEGACY_LANGUAGE_KEY = 'jssandbox:language'

interface TabsState {
  tabs: Tab[]
  activeId: string
}

interface TabDefaults {
  defaultLanguage: Language
  defaultRuntime: Runtime
}

function isLanguage(value: unknown): value is Language {
  return (
    value === 'javascript' || value === 'typescript' || value === 'jsx' || value === 'tsx'
  )
}

function isRuntime(value: unknown): value is Runtime {
  return value === 'node' || value === 'browser' || value === 'hybrid'
}

function normalizeTab(value: unknown): Tab | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  if (typeof raw.id !== 'string' || !raw.id || typeof raw.code !== 'string') return null

  const runtime = isRuntime(raw.runtime) ? raw.runtime : 'node'
  const name =
    typeof raw.name === 'string' && raw.name.trim()
      ? raw.name.trim().slice(0, 80)
      : 'Snippet'
  const code = raw.code
  const filePath =
    typeof raw.filePath === 'string' && raw.filePath.trim()
      ? raw.filePath
      : undefined

  return {
    id: raw.id,
    name,
    code,
    language: isLanguage(raw.language) ? raw.language : 'javascript',
    runtime,
    preview: typeof raw.preview === 'boolean' ? raw.preview : runtime !== 'node',
    filePath,
    savedCode:
      typeof raw.savedCode === 'string' ? raw.savedCode : filePath ? code : undefined
  }
}

function createTab(partial: Partial<Tab> = {}): Tab {
  return {
    id: newId(),
    name: 'Snippet',
    code: '',
    language: 'javascript',
    runtime: 'node',
    preview: false,
    ...partial
  }
}

function loadTabs(defaults: TabDefaults): TabsState {
  const stored = readJson<unknown>(TABS_KEY, null)
  if (stored && typeof stored === 'object') {
    const raw = stored as { tabs?: unknown; activeId?: unknown }
    if (Array.isArray(raw.tabs)) {
      const seen = new Set<string>()
      const tabs = raw.tabs
        .map(normalizeTab)
        .filter((tab): tab is Tab => !!tab && !seen.has(tab.id) && !!seen.add(tab.id))

      if (tabs.length > 0) {
        const activeId =
          typeof raw.activeId === 'string' && tabs.some((tab) => tab.id === raw.activeId)
            ? raw.activeId
            : tabs[0].id
        return { tabs, activeId }
      }
    }
  }

  const legacyLanguage = localStorage.getItem(LEGACY_LANGUAGE_KEY)
  const tab = createTab({
    name: 'Snippet 1',
    code: localStorage.getItem(LEGACY_CODE_KEY) ?? DEFAULT_CODE,
    language: isLanguage(legacyLanguage) ? legacyLanguage : defaults.defaultLanguage,
    runtime: defaults.defaultRuntime,
    preview: defaults.defaultRuntime !== 'node'
  })
  return { tabs: [tab], activeId: tab.id }
}

export function useTabs(defaults: TabDefaults) {
  const defaultsRef = useRef(defaults)
  defaultsRef.current = defaults
  const [state, setState] = useState<TabsState>(() => loadTabs(defaults))
  const stateRef = useRef(state)
  stateRef.current = state
  const closedTabsRef = useRef<Array<{ tab: Tab; index: number }>>([])
  const [closedCount, setClosedCount] = useState(0)

  const activeTab = useMemo(
    () => state.tabs.find((tab) => tab.id === state.activeId) ?? state.tabs[0],
    [state]
  )

  useEffect(() => {
    const timer = window.setTimeout(() => writeJson(TABS_KEY, state), 250)
    return () => window.clearTimeout(timer)
  }, [state])

  const selectTab = useCallback((id: string) => {
    setState((previous) =>
      previous.tabs.some((tab) => tab.id === id)
        ? { ...previous, activeId: id }
        : previous
    )
  }, [])

  const updateTab = useCallback((id: string, patch: Partial<Tab>) => {
    setState((previous) => ({
      ...previous,
      tabs: previous.tabs.map((tab) => (tab.id === id ? { ...tab, ...patch } : tab))
    }))
  }, [])

  const updateActive = useCallback((patch: Partial<Tab>) => {
    setState((previous) => ({
      ...previous,
      tabs: previous.tabs.map((tab) =>
        tab.id === previous.activeId ? { ...tab, ...patch } : tab
      )
    }))
  }, [])

  const addTab = useCallback((initial?: Partial<Tab>) => {
    setState((previous) => {
      const runtime = initial?.runtime ?? defaultsRef.current.defaultRuntime
      const names = new Set(previous.tabs.map((tab) => tab.name))
      let nextNumber = previous.tabs.length + 1
      while (names.has(`Snippet ${nextNumber}`)) nextNumber += 1
      const tab = createTab({
        name: `Snippet ${nextNumber}`,
        code: '',
        language: initial?.language ?? defaultsRef.current.defaultLanguage,
        runtime,
        preview: initial?.preview ?? runtime !== 'node',
        ...initial
      })
      return { tabs: [...previous.tabs, tab], activeId: tab.id }
    })
  }, [])

  const closeTab = useCallback((id: string) => {
    const current = stateRef.current
    if (current.tabs.length <= 1) return
    const index = current.tabs.findIndex((tab) => tab.id === id)
    if (index === -1) return
    const tab = current.tabs[index]
    closedTabsRef.current = [
      ...closedTabsRef.current.slice(-19),
      { tab, index }
    ]
    setClosedCount(closedTabsRef.current.length)

    setState((previous) => {
      if (previous.tabs.length <= 1) return previous
      const currentIndex = previous.tabs.findIndex((entry) => entry.id === id)
      if (currentIndex === -1) return previous
      const tabs = previous.tabs.filter((entry) => entry.id !== id)
      const activeId =
        previous.activeId === id
          ? tabs[Math.max(0, Math.min(currentIndex - 1, tabs.length - 1))].id
          : previous.activeId
      return { tabs, activeId }
    })
  }, [])

  const reopenClosedTab = useCallback(() => {
    const closed = closedTabsRef.current.pop()
    if (!closed) return
    setClosedCount(closedTabsRef.current.length)
    setState((previous) => {
      if (previous.tabs.some((tab) => tab.id === closed.tab.id)) return previous
      const index = Math.max(0, Math.min(closed.index, previous.tabs.length))
      const tabs = [
        ...previous.tabs.slice(0, index),
        closed.tab,
        ...previous.tabs.slice(index)
      ]
      return { tabs, activeId: closed.tab.id }
    })
  }, [])

  const renameTab = useCallback((id: string, name: string) => {
    const next = name.trim().slice(0, 80)
    if (!next) return
    setState((previous) => ({
      ...previous,
      tabs: previous.tabs.map((tab) => (tab.id === id ? { ...tab, name: next } : tab))
    }))
  }, [])

  const openSnippet = useCallback(
    (snippet: Snippet) => {
      addTab({
        name: snippet.name,
        code: snippet.code,
        language: snippet.language,
        runtime: snippet.runtime,
        preview: snippet.runtime !== 'node'
      })
    },
    [addTab]
  )

  /** Replaces the workspace tabs, e.g. after restoring a .jssandbox snapshot. */
  const restoreTabs = useCallback(
    (
      inputs: Array<{
        name: string
        code: string
        language: Language
        runtime: Runtime
        preview?: boolean
      }>,
      activeIndex = 0
    ) => {
      const tabs = inputs.map((input) => {
        const runtime = isRuntime(input.runtime) ? input.runtime : 'node'
        return normalizeTab({
          ...input,
          id: newId(),
          name: input.name,
          runtime,
          preview: input.preview ?? runtime !== 'node'
        })
      }).filter((tab): tab is Tab => tab !== null)
      if (tabs.length === 0) return
      const index = Math.max(0, Math.min(tabs.length - 1, Math.round(activeIndex) || 0))
      closedTabsRef.current = []
      setClosedCount(0)
      setState({ tabs, activeId: tabs[index].id })
    },
    []
  )

  return {
    tabs: state.tabs,
    activeId: state.activeId,
    activeTab,
    selectTab,
    updateTab,
    updateActive,
    addTab,
    closeTab,
    reopenClosedTab,
    canReopenTab: closedCount > 0,
    renameTab,
    openSnippet,
    restoreTabs
  }
}
