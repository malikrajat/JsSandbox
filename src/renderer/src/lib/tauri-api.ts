import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import type {
  AiChatRequest,
  AiModelsRequest,
  AppInfo,
  CompilePayload,
  CompileRequest,
  JsSandboxApi,
  MenuAction,
  OpenFileResult,
  PackageEvent,
  PackageInfo,
  PackageOperationRequest,
  RunEvent,
  RunRequest,
  SaveFileRequest,
  SaveFileResult,
  TypeBundle,
  TypeRequest,
  UpdateCheckResult,
  UpdateDownloadProgress,
  UpdateDownloadRequest,
  UpdateDownloadResult,
  UpdateNotification,
  WorkspacePreview
} from '../../../shared/types'

function errorFrom(reason: unknown): Error {
  if (reason instanceof Error) return reason
  if (typeof reason === 'string') return new Error(reason)
  try {
    return new Error(JSON.stringify(reason))
  } catch {
    return new Error(String(reason))
  }
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args)
  } catch (reason) {
    throw errorFrom(reason)
  }
}

function subscribe<T>(event: string, listener: (payload: T) => void): () => void {
  let unlisten: UnlistenFn | null = null
  let disposed = false
  void listen<T>(event, (message) => listener(message.payload))
    .then((stop) => {
      if (disposed) {
        stop()
      } else {
        unlisten = stop
      }
    })
    .catch((error) => console.error(`Could not subscribe to ${event}`, error))

  return () => {
    disposed = true
    unlisten?.()
    unlisten = null
  }
}

function webviewVersion(): string {
  const userAgent = navigator.userAgent
  const edge = userAgent.match(/Edg\/([\d.]+)/)
  if (edge) return edge[1]
  const chromium = userAgent.match(/Chrome\/([\d.]+)/)
  if (chromium) return chromium[1]
  const safari = userAgent.match(/Version\/([\d.]+).*Safari/)
  if (safari) return safari[1]
  const firefox = userAgent.match(/Firefox\/([\d.]+)/)
  if (firefox) return firefox[1]
  return 'unknown'
}

const api: JsSandboxApi = {
  getAppInfo: async () => {
    const info = await call<AppInfo>('app_info')
    return { ...info, webview: info.webview || webviewVersion() }
  },
  run: (request: RunRequest) => call<{ runId: string }>('run_start', { request }),
  cancel: () => call<void>('run_cancel'),
  compile: (request: CompileRequest) => call<CompilePayload>('code_compile', { request }),
  pickDirectory: () => call<string | null>('dialog_pick_directory'),
  onRunEvent: (listener) => subscribe<RunEvent>('run:event', listener),

  listPackages: (cwd: string) => call<PackageInfo[]>('packages_list', { cwd }),
  startPackageOperation: (request: PackageOperationRequest) =>
    call<{ jobId: string }>('packages_start', { request }),
  cancelPackageOperation: (jobId: string) =>
    call<void>('packages_cancel', { jobId }),
  onPackageEvent: (listener) => subscribe<PackageEvent>('package:event', listener),

  hasApiKey: (providerId?: string) =>
    call<boolean>('ai_has_key', { providerId: providerId ?? null }),
  setApiKey: (providerId: string, key: string) =>
    call<void>('ai_set_key', { providerId, key }),
  clearApiKey: (providerId: string) =>
    call<void>('ai_clear_key', { providerId }),
  aiChat: (request: AiChatRequest) =>
    call<{ text: string }>('ai_chat', { request }),
  aiModels: (request: AiModelsRequest) =>
    call<{ models: string[] }>('ai_models', { request }),

  checkUpdates: (feed?: string) =>
    call<UpdateCheckResult>('updates_check', { feed: feed ?? null }),
  notifyUpdate: (notification: UpdateNotification) =>
    call<boolean>('updates_notify', { notification }),
  onUpdateNotificationClick: (listener) =>
    subscribe<void>('updates:open', () => listener()),
  downloadUpdate: (request: UpdateDownloadRequest) =>
    call<UpdateDownloadResult>('updates_download', { request }),
  onUpdateDownloadProgress: (listener) =>
    subscribe<UpdateDownloadProgress>('updates:download-progress', listener),

  openExternal: (url: string) => call<void>('shell_open_external', { url }),
  menuAction: (action: MenuAction) => call<void>('menu_action', { action }),
  openFile: () => call<OpenFileResult | null>('file_open'),
  saveFile: (request: SaveFileRequest) =>
    call<SaveFileResult | null>('file_save', { request }),
  readFilePath: (path: string) => call<OpenFileResult>('file_read_path', { path }),
  workspacePreview: (cwd: string) => call<WorkspacePreview>('workspace_preview', { cwd }),
  revealPath: (path: string) => call<void>('reveal_path', { path }),
  loadTypes: (request: TypeRequest) => call<TypeBundle>('types_load', { request })
}

window.jssandbox = api

export {}
