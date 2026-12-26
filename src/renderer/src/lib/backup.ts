export const BACKUP_FORMAT = 'jssandbox-backup'
export const BACKUP_VERSION = 1
export const STORAGE_PREFIX = 'jssandbox:'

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
  return { profiles: entries['jssandbox:env.v1'] ? 1 : 0, vars: countArray(entries, 'jssandbox:env.v1').length }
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
    settings: typeof archive.entries['jssandbox:settings.v1'] === 'string',
    labels: []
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
  | { ok: true; archive: BackupArchive; summary: BackupSummary }
  | { ok: false; error: string }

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
  if (!candidate.entries || typeof candidate.entries !== 'object' || Array.isArray(candidate.entries)) {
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
export function applyBackupArchive(storage: StorageLike, archive: BackupArchive): number {
  const existing: string[] = []
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (key && key.startsWith(STORAGE_PREFIX)) existing.push(key)
  }
  for (const key of existing) storage.removeItem(key)
  let written = 0
  for (const [key, value] of Object.entries(archive.entries)) {
    if (!key.startsWith(STORAGE_PREFIX)) continue
    storage.setItem(key, value)
    written += 1
  }
  return written
}
