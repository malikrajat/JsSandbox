import { useCallback, useEffect, useState } from 'react'
import type { Language, Runtime } from '../../../shared/types'
import type { EditorSettings, ThemeId, ThemeMode } from '../types'
import { DEFAULT_SETTINGS, THEMES, isLightTheme } from '../types'
import { clamp, readJson, writeJson } from '../lib/storage'

const SETTINGS_KEY = 'jssandbox:settings.v1'
const LEGACY_AUTO_RUN_KEY = 'jssandbox:autoRun'

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function numeric(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? clamp(value, min, max)
    : fallback
}

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback
}

function isTheme(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value)
}

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark'
}

function isLayout(value: unknown): value is EditorSettings['layout'] {
  return value === 'horizontal' || value === 'vertical'
}

function isRuntime(value: unknown): value is Runtime {
  return value === 'node' || value === 'browser' || value === 'hybrid'
}

function isLanguage(value: unknown): value is Language {
  return (
    value === 'javascript' || value === 'typescript' || value === 'jsx' || value === 'tsx'
  )
}

function isQuoteProps(value: unknown): value is EditorSettings['quoteProps'] {
  return value === 'as-needed' || value === 'consistent' || value === 'preserve'
}

function isTrailingComma(value: unknown): value is EditorSettings['trailingComma'] {
  return value === 'none' || value === 'es5' || value === 'all'
}

function isArrowParens(value: unknown): value is EditorSettings['arrowParens'] {
  return value === 'always' || value === 'avoid'
}

function loadSettings(): EditorSettings {
  const stored = readJson<Partial<EditorSettings>>(SETTINGS_KEY, {})
  const legacyAutoRun = localStorage.getItem(LEGACY_AUTO_RUN_KEY)
  const defaultAutoRun =
    legacyAutoRun !== null ? legacyAutoRun !== 'false' : DEFAULT_SETTINGS.autoRun
  const storedTheme = isTheme(stored.theme) ? stored.theme : DEFAULT_SETTINGS.theme
  const defaultThemeMode: ThemeMode = isLightTheme(storedTheme) ? 'light' : 'dark'

  return {
    autoRun: bool(stored.autoRun, defaultAutoRun),
    autoLog: bool(stored.autoLog, DEFAULT_SETTINGS.autoLog),
    clearOnRun: bool(stored.clearOnRun, DEFAULT_SETTINGS.clearOnRun),
    confirmClose: bool(stored.confirmClose, DEFAULT_SETTINGS.confirmClose),
    autoSave: bool(stored.autoSave, DEFAULT_SETTINGS.autoSave),
    defaultRuntime: isRuntime(stored.defaultRuntime)
      ? stored.defaultRuntime
      : DEFAULT_SETTINGS.defaultRuntime,
    defaultLanguage: isLanguage(stored.defaultLanguage)
      ? stored.defaultLanguage
      : DEFAULT_SETTINGS.defaultLanguage,

    inlineDiagnostics: bool(
      stored.inlineDiagnostics,
      DEFAULT_SETTINGS.inlineDiagnostics
    ),
    vimMode: bool(stored.vimMode, DEFAULT_SETTINGS.vimMode),
    autoCloseBrackets: bool(
      stored.autoCloseBrackets,
      DEFAULT_SETTINGS.autoCloseBrackets
    ),
    fontLigatures: bool(stored.fontLigatures, DEFAULT_SETTINGS.fontLigatures),
    invisibles: bool(stored.invisibles, DEFAULT_SETTINGS.invisibles),
    highlightActiveLine: bool(
      stored.highlightActiveLine,
      DEFAULT_SETTINGS.highlightActiveLine
    ),
    suggestions: bool(stored.suggestions, DEFAULT_SETTINGS.suggestions),
    hoverInfo: bool(stored.hoverInfo, DEFAULT_SETTINGS.hoverInfo),
    signatures: bool(stored.signatures, DEFAULT_SETTINGS.signatures),
    wordWrap: bool(stored.wordWrap, DEFAULT_SETTINGS.wordWrap),
    minimap: bool(stored.minimap, DEFAULT_SETTINGS.minimap),
    lineNumbers: bool(stored.lineNumbers, DEFAULT_SETTINGS.lineNumbers),
    tabSize: stored.tabSize === 4 ? 4 : 2,
    fontSize: numeric(stored.fontSize, DEFAULT_SETTINGS.fontSize, 10, 24),
    fontFamily: text(stored.fontFamily, DEFAULT_SETTINGS.fontFamily),

    autoFormat: bool(stored.autoFormat, DEFAULT_SETTINGS.autoFormat),
    printWidth: numeric(stored.printWidth, DEFAULT_SETTINGS.printWidth, 40, 160),
    formatTabWidth: numeric(
      stored.formatTabWidth,
      DEFAULT_SETTINGS.formatTabWidth,
      1,
      8
    ),
    semi: bool(stored.semi, DEFAULT_SETTINGS.semi),
    singleQuote: bool(stored.singleQuote, DEFAULT_SETTINGS.singleQuote),
    quoteProps: isQuoteProps(stored.quoteProps)
      ? stored.quoteProps
      : DEFAULT_SETTINGS.quoteProps,
    jsxSingleQuote: bool(stored.jsxSingleQuote, DEFAULT_SETTINGS.jsxSingleQuote),
    trailingComma: isTrailingComma(stored.trailingComma)
      ? stored.trailingComma
      : DEFAULT_SETTINGS.trailingComma,
    bracketSpacing: bool(stored.bracketSpacing, DEFAULT_SETTINGS.bracketSpacing),
    arrowParens: isArrowParens(stored.arrowParens)
      ? stored.arrowParens
      : DEFAULT_SETTINGS.arrowParens,

    theme: storedTheme,
    themeMode: isThemeMode(stored.themeMode) ? stored.themeMode : defaultThemeMode,
    layout: isLayout(stored.layout) ? stored.layout : DEFAULT_SETTINGS.layout,
    showTabBarSingle: bool(stored.showTabBarSingle, DEFAULT_SETTINGS.showTabBarSingle),
    showActivityBar: bool(stored.showActivityBar, DEFAULT_SETTINGS.showActivityBar),
    showStatusBar: bool(stored.showStatusBar, DEFAULT_SETTINGS.showStatusBar),
    highContrast: bool(stored.highContrast, DEFAULT_SETTINGS.highContrast),
    reduceMotion: bool(stored.reduceMotion, DEFAULT_SETTINGS.reduceMotion),

    showUndefined: bool(stored.showUndefined, DEFAULT_SETTINGS.showUndefined),
    loopProtection: bool(stored.loopProtection, DEFAULT_SETTINGS.loopProtection),
    autoUpdates: bool(stored.autoUpdates, DEFAULT_SETTINGS.autoUpdates),
    updateFeed: text(stored.updateFeed, DEFAULT_SETTINGS.updateFeed),

    npmPath: text(stored.npmPath, DEFAULT_SETTINGS.npmPath),
    npmrc: text(stored.npmrc, DEFAULT_SETTINGS.npmrc)
  }
}

export function useSettings() {
  const [settings, setSettings] = useState<EditorSettings>(loadSettings)

  useEffect(() => {
    writeJson(SETTINGS_KEY, settings)
  }, [settings])

  const update = useCallback((patch: Partial<EditorSettings>) => {
    setSettings((previous) => {
      const next = { ...previous, ...patch }
      next.fontSize = clamp(next.fontSize, 10, 24)
      next.tabSize = next.tabSize === 4 ? 4 : 2
      next.printWidth = clamp(next.printWidth, 40, 160)
      next.formatTabWidth = clamp(next.formatTabWidth, 1, 8)
      return next
    })
  }, [])

  return { settings, update }
}
