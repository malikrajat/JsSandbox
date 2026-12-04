import { contextBridge, ipcRenderer } from 'electron'
import type {
  AiChatRequest,
  AiModelsRequest,
  AppInfo,
  CompilePayload,
  CompileRequest,
  PackageEvent,
  PackageInfo,
  PackageOperationRequest,
  RunEvent,
  JsSandboxApi,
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
  OpenFileResult,
  MenuAction
} from '../shared/types'

const api: JsSandboxApi = {
  getAppInfo: () => ipcRenderer.invoke('app:info') as Promise<AppInfo>,
  run: (request: RunRequest) =>
    ipcRenderer.invoke('run:start', request) as Promise<{ runId: string }>,
  cancel: () => ipcRenderer.invoke('run:cancel') as Promise<void>,
  compile: (request: CompileRequest) =>
    ipcRenderer.invoke('code:compile', request) as Promise<CompilePayload>,
  pickDirectory: () => ipcRenderer.invoke('dialog:pick-directory') as Promise<string | null>,
  onRunEvent: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, event: RunEvent) => listener(event)
    ipcRenderer.on('run:event', handler)
    return () => {
      ipcRenderer.removeListener('run:event', handler)
    }
  },
  listPackages: (cwd: string) =>
    ipcRenderer.invoke('packages:list', cwd) as Promise<PackageInfo[]>,
  startPackageOperation: (request: PackageOperationRequest) =>
    ipcRenderer.invoke('packages:start', request) as Promise<{ jobId: string }>,
  cancelPackageOperation: (jobId: string) =>
    ipcRenderer.invoke('packages:cancel', jobId) as Promise<void>,
  onPackageEvent: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, event: PackageEvent) => listener(event)
    ipcRenderer.on('package:event', handler)
    return () => {
      ipcRenderer.removeListener('package:event', handler)
    }
  },
  hasApiKey: (providerId?: string) =>
    ipcRenderer.invoke('ai:has-key', providerId) as Promise<boolean>,
  setApiKey: (providerId: string, key: string) =>
    ipcRenderer.invoke('ai:set-key', providerId, key) as Promise<void>,
  clearApiKey: (providerId: string) =>
    ipcRenderer.invoke('ai:clear-key', providerId) as Promise<void>,
  aiChat: (request: AiChatRequest) =>
    ipcRenderer.invoke('ai:chat', request) as Promise<{ text: string }>,
  aiModels: (request: AiModelsRequest) =>
    ipcRenderer.invoke('ai:models', request) as Promise<{ models: string[] }>,
  checkUpdates: (feed?: string) =>
    ipcRenderer.invoke('updates:check', feed) as Promise<UpdateCheckResult>,
  notifyUpdate: (notification: UpdateNotification) =>
    ipcRenderer.invoke('updates:notify', notification) as Promise<boolean>,
  onUpdateNotificationClick: (listener) => {
    const handler = () => listener()
    ipcRenderer.on('updates:open', handler)
    return () => {
      ipcRenderer.removeListener('updates:open', handler)
    }
  },
  downloadUpdate: (request: UpdateDownloadRequest) =>
    ipcRenderer.invoke('updates:download', request) as Promise<UpdateDownloadResult>,
  onUpdateDownloadProgress: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: UpdateDownloadProgress) =>
      listener(progress)
    ipcRenderer.on('updates:download-progress', handler)
    return () => {
      ipcRenderer.removeListener('updates:download-progress', handler)
    }
  },
  openExternal: (url: string) =>
    ipcRenderer.invoke('shell:open-external', url) as Promise<void>,
  menuAction: (action: MenuAction) =>
    ipcRenderer.invoke('menu:action', action) as Promise<void>,
  openFile: () => ipcRenderer.invoke('file:open') as Promise<OpenFileResult | null>,
  saveFile: (request: SaveFileRequest) =>
    ipcRenderer.invoke('file:save', request) as Promise<SaveFileResult | null>,
  loadTypes: (request: TypeRequest) =>
    ipcRenderer.invoke('types:load', request) as Promise<TypeBundle>
}

contextBridge.exposeInMainWorld('jssandbox', api)
