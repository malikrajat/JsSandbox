import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  shell,
  type OpenDialogOptions
} from 'electron'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  AiChatRequest,
  AiModelsRequest,
  AppInfo,
  CompileRequest,
  PackageOperationRequest,
  RunRequest,
  SaveFileRequest,
  TypeRequest,
  UpdateDownloadRequest,
  UpdateNotification,
  MenuAction
} from '../shared/types'
import { chat, listModels, aiKeySecretName } from './ai-service'
import { openTextFile, saveTextFile } from './file-service'
import { PackageService } from './package-service'
import { RunService } from './run-service'
import { clearSecret, hasSecret, setSecret } from './secrets'
import { TypeService } from './type-service'
import { checkForUpdates, downloadUpdate } from './update-service'

const APP_ID = 'com.jssandbox.app'
const DEV_APP_ID = `${APP_ID}.dev`

let mainWindow: BrowserWindow | null = null
let service: RunService | null = null
let packages: PackageService | null = null

app.setName('JsSandbox')
app.setAppUserModelId(app.isPackaged ? APP_ID : DEV_APP_ID)

function packagedAppRoot(): string {
  const appPath = app.getAppPath()
  return appPath.endsWith('.asar') ? `${appPath}.unpacked` : appPath
}

function esbuildBinaryPath(): string | null {
  if (!app.isPackaged) return null
  const platformPackage = `${process.platform}-${process.arch}`
  const parts =
    process.platform === 'win32'
      ? ['node_modules', '@esbuild', platformPackage, 'esbuild.exe']
      : ['node_modules', '@esbuild', platformPackage, 'bin', 'esbuild']
  const candidate = join(packagedAppRoot(), ...parts)
  return existsSync(candidate) ? candidate : null
}

function appIconPath(
  format: 'png' | 'ico' = process.platform === 'win32' ? 'ico' : 'png'
): string | undefined {
  const file = format === 'ico' ? 'icon.ico' : 'icon.png'
  const candidate = app.isPackaged
    ? join(process.resourcesPath, file)
    : join(app.getAppPath(), 'build', file)
  if (!existsSync(candidate)) {
    const fallback = app.isPackaged
      ? join(process.resourcesPath, 'icon.png')
      : join(app.getAppPath(), 'build', 'icon.png')
    return existsSync(fallback) ? fallback : undefined
  }
  return candidate
}

function nativeUpdateIcon() {
  const path = appIconPath('png')
  if (!path) return undefined
  const image = nativeImage.createFromPath(path)
  return image.isEmpty() ? undefined : image
}

const liveNotifications = new Set<Notification>()

function showUpdateNotification(notification: UpdateNotification): boolean {
  if (!Notification.isSupported()) return false
  const version =
    typeof notification?.version === 'string'
      ? notification.version.trim().slice(0, 64)
      : ''
  if (!version) return false
  const body =
    typeof notification.notes === 'string' && notification.notes.trim()
      ? notification.notes.trim().replace(/\s+/g, ' ').slice(0, 180)
      : 'A new version is ready. Click to review and download it.'
  const nativeNotification = new Notification({
    title: `JsSandbox ${version} is available`,
    body,
    icon: nativeUpdateIcon(),
    silent: false,
    urgency: 'normal'
  })
  nativeNotification.on('click', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    mainWindow.webContents.send('updates:open')
  })
  nativeNotification.on('close', () => liveNotifications.delete(nativeNotification))
  nativeNotification.on('failed', () => liveNotifications.delete(nativeNotification))
  liveNotifications.add(nativeNotification)
  nativeNotification.show()
  return true
}

async function openExternalUrl(rawUrl: unknown): Promise<void> {
  if (typeof rawUrl !== 'string') throw new Error('Invalid URL.')
  const candidate = rawUrl.trim()
  if (!candidate || candidate.length > 4096) throw new Error('Invalid URL.')
  const url = new URL(candidate)
  if (url.protocol !== 'http:' && url.protocol !== 'https:' && url.protocol !== 'mailto:') {
    throw new Error('Only http, https and mailto links can be opened.')
  }
  await shell.openExternal(url.toString())
}

async function resolveDefaultCwd(): Promise<string> {
  const dir = join(app.getPath('documents'), 'JsSandbox')
  await mkdir(dir, { recursive: true })
  return dir
}

function configureApplicationMenu(): void {
  // JsSandbox ships its own in-app menu, so the native menu bar (and its
  // accelerators, such as Ctrl+W closing the window) must not stay active.
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }])
    )
    return
  }
  Menu.setApplicationMenu(null)
}

function createWindow(): BrowserWindow {  const windowIcon = appIconPath()
  const window = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 940,
    minHeight: 560,
    show: false,
    backgroundColor: '#0b0f14',
    title: 'JsSandbox',
    icon: windowIcon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  })

  if (process.platform === 'win32') {
    const ico = appIconPath('ico')
    if (ico) {
      window.setAppDetails({
        appId: app.isPackaged ? APP_ID : DEV_APP_ID,
        appIconPath: ico,
        appIconIndex: 0
      })
    }
  }

  window.once('ready-to-show', () => window.show())

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    try {
      const current = new URL(window.webContents.getURL())
      const next = new URL(url)
      if (current.origin === next.origin) return
    } catch {
      // Fall through to the navigation guard.
    }
    event.preventDefault()
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url)
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })

  return window
}

function registerIpc(
  runtime: RunService,
  defaultCwd: string,
  packageRuntime: PackageService,
  typeRuntime: TypeService
): void {
  ipcMain.handle('app:info', (): AppInfo => {
    return {
      version: app.getVersion(),
      electron: process.versions.electron,
      node: process.versions.node,
      chrome: process.versions.chrome,
      cwd: defaultCwd,
      platform: process.platform
    }
  })

  ipcMain.handle('run:start', (event, request: RunRequest) => {
    if (!request || typeof request.code !== 'string') {
      throw new Error('Invalid run request')
    }
    if (request.runtime === 'browser') {
      throw new Error('Browser snippets are handled by the preview runtime.')
    }
    return { runId: runtime.start(request, event.sender) }
  })

  ipcMain.handle('run:cancel', () => {
    runtime.cancel()
  })

  ipcMain.handle('code:compile', (_event, request: CompileRequest) => {
    return runtime.compile(request)
  })

  ipcMain.handle('packages:list', (_event, cwd: string) => {
    if (typeof cwd !== 'string' || !cwd) return []
    return packageRuntime.list(cwd)
  })

  ipcMain.handle('packages:start', (event, request: PackageOperationRequest) => {
    return { jobId: packageRuntime.start(request, event.sender) }
  })

  ipcMain.handle('packages:cancel', (_event, jobId: string) => {
    packageRuntime.cancel(typeof jobId === 'string' ? jobId : undefined)
  })

  ipcMain.handle('ai:has-key', async (_event, providerId: unknown) => {
    const id = typeof providerId === 'string' ? providerId : undefined
    if (await hasSecret(aiKeySecretName(id))) return true
    if (id === 'anthropic') return hasSecret('apiKey')
    return false
  })

  ipcMain.handle('ai:set-key', async (_event, providerId: unknown, key: unknown) => {
    if (typeof key !== 'string' || !key.trim()) {
      throw new Error('The API key is empty.')
    }
    if (key.length > 20_000) {
      throw new Error('That API key is too long.')
    }
    const id =
      typeof providerId === 'string' && providerId.trim()
        ? providerId.trim().slice(0, 80)
        : 'openai'
    await setSecret(aiKeySecretName(id), key.trim())
  })

  ipcMain.handle('ai:clear-key', async (_event, providerId: unknown) => {
    const id =
      typeof providerId === 'string' && providerId.trim()
        ? providerId.trim().slice(0, 80)
        : 'openai'
    const name = aiKeySecretName(id)
    await clearSecret(name)
    if (id === 'anthropic' && name !== 'apiKey') {
      await clearSecret('apiKey')
    }
  })

  ipcMain.handle('ai:chat', (_event, request: AiChatRequest) => chat(request))

  ipcMain.handle('ai:models', (_event, request: AiModelsRequest) => listModels(request))

  ipcMain.handle('updates:check', (_event, feed: unknown) => checkForUpdates(feed))

  ipcMain.handle('updates:notify', (_event, notification: UpdateNotification) => {
    return showUpdateNotification(notification)
  })

  ipcMain.handle(
    'updates:download',
    (event, request: UpdateDownloadRequest) =>
      downloadUpdate(request, (progress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send('updates:download-progress', progress)
        }
      })
  )

  ipcMain.handle('shell:open-external', (_event, url: unknown) => openExternalUrl(url))

  ipcMain.handle('file:open', (event) => {
    const window = BrowserWindow.fromWebContents(event.sender) ?? mainWindow
    return openTextFile(window)
  })

  ipcMain.handle('file:save', (event, request: SaveFileRequest) => {
    const window = BrowserWindow.fromWebContents(event.sender) ?? mainWindow
    return saveTextFile(window, request)
  })

  ipcMain.handle('menu:action', async (event, action: MenuAction) => {
    const contents = event.sender
    const window = BrowserWindow.fromWebContents(contents) ?? mainWindow
    switch (action) {
      case 'undo':
        contents.undo()
        break
      case 'redo':
        contents.redo()
        break
      case 'cut':
        contents.cut()
        break
      case 'copy':
        contents.copy()
        break
      case 'paste':
        contents.paste()
        break
      case 'selectAll':
        contents.selectAll()
        break
      case 'reload':
        contents.reload()
        break
      case 'toggleDevTools':
        contents.toggleDevTools()
        break
      case 'quit':
        app.quit()
        break
      case 'minimize':
        window?.minimize()
        break
      case 'maximize':
        if (window?.isMaximized()) window.unmaximize()
        else window?.maximize()
        break
      case 'close':
        window?.close()
        break
      case 'toggleFullScreen':
        if (window) window.setFullScreen(!window.isFullScreen())
        break
      case 'bringToFront': {
        const windows = BrowserWindow.getAllWindows()
        for (const entry of windows) {
          if (entry.isMinimized()) entry.restore()
          entry.show()
        }
        const focused = window ?? windows[0]
        focused?.focus()
        app.focus({ steal: true })
        break
      }
      case 'about': {
        const options = {
          type: 'info' as const,
          title: 'About JsSandbox',
          message: `JsSandbox ${app.getVersion()}`,
          detail: `Electron ${process.versions.electron}\nNode.js ${process.versions.node}\nChromium ${process.versions.chrome}\n\nMIT licensed.`,
          buttons: ['OK']
        }
        if (window) await dialog.showMessageBox(window, options)
        else await dialog.showMessageBox(options)
        break
      }
      default:
        break
    }
  })

  ipcMain.handle('types:load', (_event, request: TypeRequest) => {
    return typeRuntime.load(request)
  })

  ipcMain.handle('dialog:pick-directory', async (event) => {
    const parent = BrowserWindow.fromWebContents(event.sender) ?? mainWindow ?? undefined
    const options: OpenDialogOptions = {
      title: 'Choose a working directory',
      buttonLabel: 'Use this folder',
      properties: ['openDirectory', 'createDirectory']
    }
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })
}

app.whenReady().then(async () => {
  const defaultCwd = await resolveDefaultCwd()
  const cacheDir = join(app.getPath('temp'), 'jssandbox-runs')

  const binary = esbuildBinaryPath()
  if (binary) process.env.ESBUILD_BINARY_PATH = binary

  const runnerPath = app.isPackaged
    ? join(process.resourcesPath, 'runner.js')
    : join(__dirname, 'runner.js')

  const nodePaths = [
    app.isPackaged
      ? join(packagedAppRoot(), 'node_modules')
      : join(process.cwd(), 'node_modules')
  ]

  if (app.isPackaged) {
    nodePaths.push(join(process.resourcesPath, 'types', 'node_modules'))
  }

  service = new RunService(runnerPath, cacheDir, nodePaths)
  await service.prepare()
  packages = new PackageService()
  const typeService = new TypeService(nodePaths)
  registerIpc(service, defaultCwd, packages, typeService)

  configureApplicationMenu()

  mainWindow = createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow()
    }
  })
}).catch((error) => {
  dialog.showErrorBox('JsSandbox failed to start', error instanceof Error ? error.stack ?? error.message : String(error))
  app.quit()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  service?.dispose()
  packages?.dispose()
})
