import type { ConsoleEntry, TimelineEntry } from '../types'
import type { Language, Runtime } from '../../../shared/types'

export interface BugCapsuleRun {
  timestamp: number
  status: 'success' | 'error'
  durationMs: number
  entries: ConsoleEntry[]
  timeline: TimelineEntry[]
}

export interface BugCapsule {
  format: 'jssandbox-capsule'
  version: 1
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
}

export function parseBugCapsule(raw: string): BugCapsule | null {
  try {
    const parsed = JSON.parse(raw) as Partial<BugCapsule>
    if (!parsed || typeof parsed !== 'object') return null
    if (typeof parsed.code !== 'string' || !parsed.code.trim()) return null
    if (parsed.format !== 'jssandbox-capsule') return null
    const language: Language =
      parsed.language === 'typescript' ||
      parsed.language === 'jsx' ||
      parsed.language === 'tsx'
        ? parsed.language
        : 'javascript'
    const runtime: Runtime =
      parsed.runtime === 'browser' || parsed.runtime === 'hybrid' ? parsed.runtime : 'node'
    return {
      format: 'jssandbox-capsule',
      version: 1,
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
              timestamp: Number(parsed.run.timestamp) || Date.now(),
              status: parsed.run.status === 'error' ? 'error' : 'success',
              durationMs: Number(parsed.run.durationMs) || 0,
              entries: Array.isArray(parsed.run.entries) ? parsed.run.entries : [],
              timeline: Array.isArray(parsed.run.timeline) ? parsed.run.timeline : []
            }
          : undefined
    }
  } catch {
    return null
  }
}
