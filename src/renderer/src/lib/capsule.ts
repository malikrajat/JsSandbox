import type { ConsoleEntry, EditorSettings, EnvVar, TimelineEntry } from '../types'
import { DEFAULT_SETTINGS, THEMES } from '../types'
import type { Language, Runtime } from '../../../shared/types'
import { REDACTED } from './redact'

export interface BugCapsuleRun {
  timestamp: number
  status: 'success' | 'error'
  durationMs: number
  entries: ConsoleEntry[]
  timeline: TimelineEntry[]
}

export interface CapsuleTab {
  name: string
  code: string
  language: Language
  runtime: Runtime
  preview: boolean
}

export interface CapsuleEnvVar {
  key: string
  value: string
  enabled: boolean
  secret: boolean
}

export interface CapsuleEnvProfile {
  name: string
  baseUrl: string
  vars: CapsuleEnvVar[]
}

export interface BugCapsule {
  format: 'jssandbox-capsule'
  version: 1 | 2
  createdAt: string
  notes: string
  app: {
    version: string
    tauri: string
    node: string
    webview: string
    platform: string
  }
  code: string
  language: Language
  runtime: Runtime
  cwd: string
  settings: Record<string, unknown>
  workspace?: {
    packageManager?: string
    packageJson?: string
    packageLock?: string
  }
  environment: Record<string, string>
  run?: BugCapsuleRun
  /* Version 2 workspace snapshot additions */
  tabs?: CapsuleTab[]
  activeTabIndex?: number
  environmentVariables?: CapsuleEnvVar[]
  environmentProfiles?: CapsuleEnvProfile[]
  activeProfileIndex?: number
}

export interface CapsuleSnapshotInput {
  settings: EditorSettings
  tabs: CapsuleTab[]
  activeTabIndex: number
  envProfiles: CapsuleEnvProfile[]
  activeProfileIndex: number
}

/** The settings subset that is safe and meaningful to share in a snapshot. */
export const SNAPSHOT_SETTING_KEYS: Array<keyof EditorSettings> = [
  'theme',
  'themeMode',
  'defaultRuntime',
  'defaultLanguage',
  'autoRun',
  'autoLog',
  'clearOnRun',
  'showUndefined',
  'loopProtection',
  'layout',
  'fontSize',
  'tabSize',
  'wordWrap',
  'minimap'
]

export function capsuleSettings(settings: EditorSettings): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const key of SNAPSHOT_SETTING_KEYS) {
    result[key] = settings[key]
  }
  return result
}

function isLanguage(value: unknown): value is Language {
  return value === 'javascript' || value === 'typescript' || value === 'jsx' || value === 'tsx'
}

function isRuntime(value: unknown): value is Runtime {
  return value === 'node' || value === 'browser' || value === 'hybrid'
}

function booleanSetting(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

/** Validates the shared settings subset against the current editor schema. */
export function settingsPatchFromCapsule(raw: Record<string, unknown>): Partial<EditorSettings> {
  const patch: Partial<EditorSettings> = {}
  if (THEMES.some((theme) => theme.id === raw.theme)) {
    patch.theme = raw.theme as EditorSettings['theme']
  }
  if (raw.themeMode === 'system' || raw.themeMode === 'light' || raw.themeMode === 'dark') {
    patch.themeMode = raw.themeMode
  }
  if (isRuntime(raw.defaultRuntime)) patch.defaultRuntime = raw.defaultRuntime
  if (isLanguage(raw.defaultLanguage)) patch.defaultLanguage = raw.defaultLanguage
  if (raw.layout === 'horizontal' || raw.layout === 'vertical') patch.layout = raw.layout
  if (typeof raw.autoRun === 'boolean') patch.autoRun = raw.autoRun
  if (typeof raw.autoLog === 'boolean') patch.autoLog = raw.autoLog
  if (typeof raw.clearOnRun === 'boolean') patch.clearOnRun = raw.clearOnRun
  if (typeof raw.showUndefined === 'boolean') patch.showUndefined = raw.showUndefined
  if (typeof raw.loopProtection === 'boolean') patch.loopProtection = raw.loopProtection
  if (typeof raw.fontSize === 'number' && Number.isFinite(raw.fontSize)) {
    patch.fontSize = Math.min(24, Math.max(10, raw.fontSize))
  }
  if (raw.tabSize === 2 || raw.tabSize === 4) patch.tabSize = raw.tabSize
  if (typeof raw.wordWrap === 'boolean') patch.wordWrap = raw.wordWrap
  if (typeof raw.minimap === 'boolean') patch.minimap = raw.minimap
  return patch
}

export function redactCapsuleEnv(envVars: EnvVar[]): CapsuleEnvVar[] {
  return envVars
    .filter((entry) => entry.key.trim())
    .map((entry) => ({
      key: entry.key.trim(),
      value: entry.secret ? REDACTED : entry.value,
      enabled: entry.enabled,
      secret: entry.secret === true
    }))
}

/** Builds the version-2 workspace snapshot fields for capsule export. */
export function buildCapsuleSnapshot(
  input: CapsuleSnapshotInput
): Pick<
  BugCapsule,
  | 'tabs'
  | 'activeTabIndex'
  | 'environmentVariables'
  | 'environmentProfiles'
  | 'activeProfileIndex'
  | 'settings'
> {
  const profiles = input.envProfiles.map((profile) => ({
    name: profile.name,
    baseUrl: profile.baseUrl,
    vars: profile.vars
      .filter((entry) => entry.key.trim())
      .map((entry) => ({
        key: entry.key.trim(),
        value: entry.secret ? REDACTED : entry.value,
        enabled: entry.enabled,
        secret: entry.secret
      }))
  }))
  const activeProfile = input.envProfiles[input.activeProfileIndex]
  return {
    settings: capsuleSettings(input.settings),
    tabs: input.tabs.map((tab) => ({
      name: tab.name,
      code: tab.code,
      language: tab.language,
      runtime: tab.runtime,
      preview: tab.preview
    })),
    activeTabIndex: Math.max(0, Math.min(input.activeTabIndex, Math.max(0, input.tabs.length - 1))),
    environmentProfiles: profiles,
    activeProfileIndex: Math.max(0, input.activeProfileIndex),
    environmentVariables: activeProfile
      ? activeProfile.vars
          .filter((entry) => entry.key.trim())
          .map((entry) => ({
            key: entry.key.trim(),
            value: entry.secret ? REDACTED : entry.value,
            enabled: entry.enabled,
            secret: entry.secret
          }))
      : []
  }
}

/** Removes optional sections from a capsule payload before saving or previewing. */
export function selectCapsuleSections(
  capsule: BugCapsule,
  options: { settings: boolean; environment: boolean; tabs: boolean; output: boolean }
): BugCapsule {
  const next: BugCapsule = {
    ...capsule,
    settings: options.settings ? capsule.settings : {},
    environment: options.environment ? capsule.environment : {},
    run: options.output ? capsule.run : undefined
  }
  if (!options.environment) {
    next.environmentVariables = []
    next.environmentProfiles = undefined
    next.activeProfileIndex = undefined
  }
  if (!options.tabs) {
    next.tabs = undefined
    next.activeTabIndex = undefined
  }
  return next
}

function normalizeEnvVarList(value: unknown): CapsuleEnvVar[] {
  if (!Array.isArray(value)) return []
  return value
    .map((entry): CapsuleEnvVar | null => {
      if (!entry || typeof entry !== 'object') return null
      const raw = entry as Record<string, unknown>
      if (typeof raw.key !== 'string' || !raw.key.trim()) return null
      return {
        key: raw.key.trim().slice(0, 200),
        value: typeof raw.value === 'string' ? raw.value.slice(0, 16_384) : '',
        enabled: raw.enabled !== false,
        secret: raw.secret === true
      }
    })
    .filter((entry): entry is CapsuleEnvVar => entry !== null)
}

function normalizeEnvProfiles(value: unknown): CapsuleEnvProfile[] | undefined {
  if (!Array.isArray(value)) return undefined
  const profiles = value
    .map((entry): CapsuleEnvProfile | null => {
      if (!entry || typeof entry !== 'object') return null
      const raw = entry as Record<string, unknown>
      const name =
        typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : 'Profile'
      return {
        name,
        baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl.slice(0, 2048) : '',
        vars: normalizeEnvVarList(raw.vars)
      }
    })
    .filter((entry): entry is CapsuleEnvProfile => entry !== null)
  return profiles.length > 0 ? profiles : undefined
}

const MAX_RUN_ENTRIES = 500
const MAX_RUN_TIMELINE = 500
const MAX_RUN_TEXT_CHARS = 2_000_000
const MAX_ENTRY_TEXT_CHARS = 200_000
const ENTRY_KINDS = new Set<ConsoleEntry['kind']>([
  'log',
  'info',
  'warn',
  'error',
  'debug',
  'trace',
  'result'
])

function normalizeRunEntries(value: unknown): ConsoleEntry[] {
  if (!Array.isArray(value)) return []
  const entries: ConsoleEntry[] = []
  let totalChars = 0
  for (const raw of value) {
    if (entries.length >= MAX_RUN_ENTRIES) break
    if (!raw || typeof raw !== 'object') continue
    const record = raw as Record<string, unknown>
    if (typeof record.text !== 'string') continue
    const text = record.text.slice(0, MAX_ENTRY_TEXT_CHARS)
    const title =
      typeof record.title === 'string' && record.title ? record.title.slice(0, 500) : undefined
    totalChars += text.length + (title?.length ?? 0)
    if (totalChars > MAX_RUN_TEXT_CHARS) break
    const kind = ENTRY_KINDS.has(record.kind as ConsoleEntry['kind'])
      ? (record.kind as ConsoleEntry['kind'])
      : 'log'
    const line =
      typeof record.line === 'number' && Number.isFinite(record.line) && record.line > 0
        ? Math.round(record.line)
        : undefined
    const timestamp =
      typeof record.timestamp === 'number' && Number.isFinite(record.timestamp)
        ? record.timestamp
        : Date.now()
    entries.push({
      id: entries.length + 1,
      kind,
      text,
      title,
      line,
      timestamp
    })
  }
  return entries
}

function normalizeRunTimeline(value: unknown): TimelineEntry[] {
  if (!Array.isArray(value)) return []
  const timeline: TimelineEntry[] = []
  for (const raw of value) {
    if (timeline.length >= MAX_RUN_TIMELINE) break
    if (!raw || typeof raw !== 'object') continue
    const record = raw as Record<string, unknown>
    if (typeof record.line !== 'number' || !Number.isFinite(record.line) || record.line <= 0) {
      continue
    }
    const text =
      typeof record.text === 'string' && record.text
        ? record.text.slice(0, MAX_ENTRY_TEXT_CHARS)
        : undefined
    timeline.push({
      id: timeline.length + 1,
      line: Math.round(record.line),
      status: record.status === 'error' ? 'error' : 'ok',
      durationMs:
        typeof record.durationMs === 'number' && Number.isFinite(record.durationMs)
          ? Math.max(0, Math.round(record.durationMs))
          : 0,
      text
    })
  }
  return timeline
}

function normalizeTabs(value: unknown): CapsuleTab[] | undefined {
  if (!Array.isArray(value)) return undefined
  const tabs = value
    .map((entry): CapsuleTab | null => {
      if (!entry || typeof entry !== 'object') return null
      const raw = entry as Record<string, unknown>
      if (typeof raw.code !== 'string') return null
      const runtime = isRuntime(raw.runtime) ? raw.runtime : 'node'
      return {
        name:
          typeof raw.name === 'string' && raw.name.trim()
            ? raw.name.trim().slice(0, 80)
            : 'Snippet',
        code: raw.code,
        language: isLanguage(raw.language) ? raw.language : 'javascript',
        runtime,
        preview: typeof raw.preview === 'boolean' ? raw.preview : runtime !== 'node'
      }
    })
    .filter((entry): entry is CapsuleTab => entry !== null)
  return tabs.length > 0 ? tabs : undefined
}

export function parseBugCapsule(raw: string): BugCapsule | null {
  try {
    const parsed = JSON.parse(raw) as Partial<BugCapsule>
    if (!parsed || typeof parsed !== 'object') return null
    if (typeof parsed.code !== 'string' || !parsed.code.trim()) return null
    if (parsed.format !== 'jssandbox-capsule') return null
    const language: Language = isLanguage(parsed.language) ? parsed.language : 'javascript'
    const runtime: Runtime = isRuntime(parsed.runtime) ? parsed.runtime : 'node'
    const version: 1 | 2 = parsed.version === 2 ? 2 : 1
    return {
      format: 'jssandbox-capsule',
      version,
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
      notes: typeof parsed.notes === 'string' ? parsed.notes : '',
      app:
        parsed.app && typeof parsed.app === 'object'
          ? {
              version: String(parsed.app.version ?? 'unknown'),
              tauri: String(parsed.app.tauri ?? 'unknown'),
              node: String(parsed.app.node ?? 'unknown'),
              webview: String(parsed.app.webview ?? 'unknown'),
              platform: String(parsed.app.platform ?? 'unknown')
            }
          : {
              version: 'unknown',
              tauri: 'unknown',
              node: 'unknown',
              webview: 'unknown',
              platform: 'unknown'
            },
      code: parsed.code,
      language,
      runtime,
      cwd: typeof parsed.cwd === 'string' ? parsed.cwd : '',
      settings:
        parsed.settings && typeof parsed.settings === 'object'
          ? (parsed.settings as Record<string, unknown>)
          : {},
      workspace:
        parsed.workspace && typeof parsed.workspace === 'object'
          ? {
              packageManager:
                typeof parsed.workspace.packageManager === 'string'
                  ? parsed.workspace.packageManager
                  : undefined,
              packageJson:
                typeof parsed.workspace.packageJson === 'string'
                  ? parsed.workspace.packageJson
                  : undefined,
              packageLock:
                typeof parsed.workspace.packageLock === 'string'
                  ? parsed.workspace.packageLock
                  : undefined
            }
          : undefined,
      environment:
        parsed.environment && typeof parsed.environment === 'object'
          ? Object.fromEntries(
              Object.entries(parsed.environment).map(([key, value]) => [key, String(value)])
            )
          : {},
      run:
        parsed.run && typeof parsed.run === 'object'
          ? {
              timestamp:
                Number.isFinite(Number(parsed.run.timestamp)) && Number(parsed.run.timestamp) > 0
                  ? Number(parsed.run.timestamp)
                  : Date.now(),
              status: parsed.run.status === 'error' ? 'error' : 'success',
              durationMs:
                Number.isFinite(Number(parsed.run.durationMs)) && Number(parsed.run.durationMs) > 0
                  ? Math.round(Number(parsed.run.durationMs))
                  : 0,
              entries: normalizeRunEntries(parsed.run.entries),
              timeline: normalizeRunTimeline(parsed.run.timeline)
            }
          : undefined,
      tabs: normalizeTabs(parsed.tabs),
      activeTabIndex:
        typeof parsed.activeTabIndex === 'number' && Number.isFinite(parsed.activeTabIndex)
          ? Math.max(0, Math.round(parsed.activeTabIndex))
          : undefined,
      environmentVariables: normalizeEnvVarList(parsed.environmentVariables),
      environmentProfiles: normalizeEnvProfiles(parsed.environmentProfiles),
      activeProfileIndex:
        typeof parsed.activeProfileIndex === 'number' && Number.isFinite(parsed.activeProfileIndex)
          ? Math.max(0, Math.round(parsed.activeProfileIndex))
          : undefined
    }
  } catch {
    return null
  }
}
