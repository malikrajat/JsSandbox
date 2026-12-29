export const BACKUP_FORMAT = 'jssandbox-backup'
export const BACKUP_VERSION = 1
export const STORAGE_PREFIX = 'jssandbox:'
export const AI_CONFIG_STORAGE_KEY = 'jssandbox:ai-config.v1'
export const SETTINGS_STORAGE_KEY = 'jssandbox:settings.v1'

/** Settings that can redirect credentials, execute code, or change update sources. */
export const SENSITIVE_SETTING_KEYS = ['npmPath', 'npmrc', 'updateFeed'] as const

export interface SensitiveBackupContents {
  /** The archive contains an AI provider endpoint/model configuration. */
  aiConfig: boolean
  /** Sensitive settings fields present in the archive's settings entry. */
  settings: string[]
}

export interface BackupArchive {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: string
  appVersion?: string
  entries: Record<string, string>
}

export interface BackupSummary {
  totalEntries: number
  tabs: number
  snippets: number
  envProfiles: number
  envVars: number
  runs: number
  pinnedRuns: number
  snapshots: number
  baselines: number
  settings: boolean
  labels: string[]
  sensitive: SensitiveBackupContents
}

export interface ApplyBackupOptions {
  /**
   * When false (the default), sensitive entries are skipped and this machine's
   * existing AI endpoint and sensitive settings are preserved.
   */
  includeSensitive?: boolean
}

interface StorageLike {
  length: number
  key(index: number): string | null
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

function countArray(entries: Record<string, string>, key: string): unknown[] {
  try {
    const parsed = JSON.parse(entries[key] ?? 'null')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function countPinned(entries: Record<string, string>): number {
  return countArray(entries, 'jssandbox:runs.v1').filter(
    (run) => !!run && typeof run === 'object' && (run as { pinned?: unknown }).pinned === true
  ).length
}

function countTabs(entries: Record<string, string>): number {
  try {
    const parsed = JSON.parse(entries['jssandbox:tabs.v2'] ?? 'null') as { tabs?: unknown } | null
    if (parsed && Array.isArray(parsed.tabs)) return parsed.tabs.length
  } catch {
    // Fall through to zero tabs.
  }
  return 0
}

function countProfileVars(entries: Record<string, string>): { profiles: number; vars: number } {
  try {
    const parsed = JSON.parse(entries['jssandbox:env-profiles.v1'] ?? 'null') as {
      profiles?: Array<{ vars?: unknown }>
    } | null
    if (parsed && Array.isArray(parsed.profiles)) {
      return {
        profiles: parsed.profiles.length,
        vars: parsed.profiles.reduce(
          (total, profile) => total + (Array.isArray(profile.vars) ? profile.vars.length : 0),
          0
        )
      }
    }
  } catch {
    // Fall through to the flat env format.
  }
  return {
    profiles: entries['jssandbox:env.v1'] ? 1 : 0,
    vars: countArray(entries, 'jssandbox:env.v1').length
  }
}

function parseSettingsObject(raw: string | null): Record<string, unknown> | null {
  if (raw === null) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}

export function sensitiveBackupContents(entries: Record<string, string>): SensitiveBackupContents {
  const settings = parseSettingsObject(entries[SETTINGS_STORAGE_KEY] ?? null)
  const settingsKeys = settings
    ? SENSITIVE_SETTING_KEYS.filter((key) => Object.prototype.hasOwnProperty.call(settings, key))
    : []
  return {
    aiConfig: Object.prototype.hasOwnProperty.call(entries, AI_CONFIG_STORAGE_KEY),
    settings: [...settingsKeys]
  }
}

export function hasSensitiveBackupContents(contents: SensitiveBackupContents): boolean {
  return contents.aiConfig || contents.settings.length > 0
}

/**
 * Returns a copy of the archive with sensitive settings removed unless the
 * caller explicitly opts in. This keeps imported backups from silently
 * redirecting saved AI keys or changing executable/update settings.
 */
export function sanitizeBackupArchive(
  archive: BackupArchive,
  includeSensitive = false
): BackupArchive {
  const entries = { ...archive.entries }
  if (includeSensitive) return { ...archive, entries }

  delete entries[AI_CONFIG_STORAGE_KEY]
  const rawSettings = entries[SETTINGS_STORAGE_KEY]
  if (rawSettings !== undefined) {
    const parsed = parseSettingsObject(rawSettings)
    if (parsed) {
      for (const key of SENSITIVE_SETTING_KEYS) delete parsed[key]
      entries[SETTINGS_STORAGE_KEY] = JSON.stringify(parsed)
    }
  }
  return { ...archive, entries }
}

/** Collects every JsSandbox key from local storage into one portable archive. */
export function buildBackupArchive(
  storage: StorageLike,
  meta: { appVersion?: string; now?: Date } = {}
): BackupArchive {
  const entries: Record<string, string> = {}
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (!key || !key.startsWith(STORAGE_PREFIX)) continue
    const value = storage.getItem(key)
    if (value !== null) entries[key] = value
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: (meta.now ?? new Date()).toISOString(),
    appVersion: meta.appVersion,
    entries
  }
}

export function summarizeBackup(archive: BackupArchive): BackupSummary {
  const env = countProfileVars(archive.entries)
  const summary: BackupSummary = {
    totalEntries: Object.keys(archive.entries).length,
    tabs: countTabs(archive.entries),
    snippets: countArray(archive.entries, 'jssandbox:snippets.v1').length,
    envProfiles: env.profiles,
    envVars: env.vars,
    runs: countArray(archive.entries, 'jssandbox:runs.v1').length,
    pinnedRuns: countPinned(archive.entries),
    snapshots: countArray(archive.entries, 'jssandbox:snapshots.v1').length,
    baselines: countArray(archive.entries, 'jssandbox:bench-baselines.v1').length,
    settings: typeof archive.entries[SETTINGS_STORAGE_KEY] === 'string',
    labels: [],
    sensitive: sensitiveBackupContents(archive.entries)
  }
  summary.labels = [
    `${summary.tabs} tab${summary.tabs === 1 ? '' : 's'}`,
    `${summary.snippets} snippet${summary.snippets === 1 ? '' : 's'}`,
    `${summary.envProfiles} profile${summary.envProfiles === 1 ? '' : 's'} (${summary.envVars} vars)`,
    `${summary.runs} run${summary.runs === 1 ? '' : 's'} (${summary.pinnedRuns} pinned)`,
    `${summary.snapshots} snapshot${summary.snapshots === 1 ? '' : 's'}`,
    `${summary.baselines} baseline${summary.baselines === 1 ? '' : 's'}`,
    summary.settings ? 'settings' : 'no settings'
  ]
  return summary
}

export type ParseBackupResult =
  { ok: true; archive: BackupArchive; summary: BackupSummary } | { ok: false; error: string }

export function parseBackupArchive(raw: string, currentVersion?: string): ParseBackupResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' }
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'That file is not a JsSandbox backup.' }
  }
  const candidate = parsed as Partial<BackupArchive>
  if (candidate.format !== BACKUP_FORMAT) {
    return { ok: false, error: 'That file is not a JsSandbox backup archive.' }
  }
  if (typeof candidate.version !== 'number' || candidate.version > BACKUP_VERSION) {
    return {
      ok: false,
      error: `This backup uses format version ${String(candidate.version)}; this app supports up to version ${BACKUP_VERSION}.`
    }
  }
  if (
    !candidate.entries ||
    typeof candidate.entries !== 'object' ||
    Array.isArray(candidate.entries)
  ) {
    return { ok: false, error: 'The backup archive is missing its data entries.' }
  }
  const entries: Record<string, string> = {}
  for (const [key, value] of Object.entries(candidate.entries)) {
    if (!key.startsWith(STORAGE_PREFIX) || typeof value !== 'string') continue
    entries[key] = value
  }
  if (Object.keys(entries).length === 0) {
    return { ok: false, error: 'The backup archive contains no JsSandbox data.' }
  }
  const archive: BackupArchive = {
    format: BACKUP_FORMAT,
    version: candidate.version,
    exportedAt:
      typeof candidate.exportedAt === 'string' ? candidate.exportedAt : new Date().toISOString(),
    appVersion:
      typeof candidate.appVersion === 'string'
        ? candidate.appVersion
        : typeof currentVersion === 'string'
          ? undefined
          : undefined,
    entries
  }
  return { ok: true, archive, summary: summarizeBackup(archive) }
}

/** Replaces all JsSandbox keys in local storage with the archive contents. */
export function applyBackupArchive(
  storage: StorageLike,
  archive: BackupArchive,
  options: ApplyBackupOptions = {}
): number {
  const includeSensitive = options.includeSensitive === true
  const previousAiConfig = storage.getItem(AI_CONFIG_STORAGE_KEY)
  const previousSettings = parseSettingsObject(storage.getItem(SETTINGS_STORAGE_KEY))
  const previousSensitiveSettings: Record<string, unknown> = {}
  if (!includeSensitive && previousSettings) {
    for (const key of SENSITIVE_SETTING_KEYS) {
      if (Object.prototype.hasOwnProperty.call(previousSettings, key)) {
        previousSensitiveSettings[key] = previousSettings[key]
      }
    }
  }

  const safeArchive = sanitizeBackupArchive(archive, includeSensitive)
  const existing: string[] = []
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (key && key.startsWith(STORAGE_PREFIX)) existing.push(key)
  }
  for (const key of existing) storage.removeItem(key)

  let written = 0
  for (const [key, value] of Object.entries(safeArchive.entries)) {
    if (!key.startsWith(STORAGE_PREFIX)) continue
    if (
      !includeSensitive &&
      key === SETTINGS_STORAGE_KEY &&
      Object.keys(previousSensitiveSettings).length > 0
    ) {
      const parsed = parseSettingsObject(value)
      storage.setItem(key, JSON.stringify({ ...(parsed ?? {}), ...previousSensitiveSettings }))
    } else {
      storage.setItem(key, value)
    }
    written += 1
  }

  if (!includeSensitive) {
    // Preserve the user's local AI provider endpoint even when the backup had
    // one; carrying the keychain-stored key over to a new endpoint would leak it.
    if (previousAiConfig !== null) {
      storage.setItem(AI_CONFIG_STORAGE_KEY, previousAiConfig)
    }
    if (
      !Object.prototype.hasOwnProperty.call(safeArchive.entries, SETTINGS_STORAGE_KEY) &&
      Object.keys(previousSensitiveSettings).length > 0
    ) {
      storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(previousSensitiveSettings))
    }
  }
  return written
}
