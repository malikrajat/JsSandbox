export type Language = 'javascript' | 'typescript' | 'jsx' | 'tsx'

export type Runtime = 'node' | 'browser' | 'hybrid'

export type LogLevel = 'log' | 'info' | 'warn' | 'error' | 'debug' | 'trace'

export interface RunRequest {
  code: string
  language: Language
  cwd: string
  runtime?: Runtime
  env?: Record<string, string>
  showUndefined?: boolean
  loopProtection?: boolean
  /** When set, the test()/bench() harness only runs declarations on this line. */
  labLine?: number
}

export interface InspectEntry {
  key: string
  value: InspectNode
}

export interface InspectNode {
  kind:
    | 'group'
    | 'string'
    | 'number'
    | 'boolean'
    | 'undefined'
    | 'null'
    | 'bigint'
    | 'symbol'
    | 'function'
    | 'object'
    | 'array'
    | 'map'
    | 'set'
    | 'typedarray'
    | 'date'
    | 'regexp'
    | 'error'
    | 'promise'
    | 'node'
    | 'circular'
    | 'custom'
  preview: string
  entries?: InspectEntry[]
  size?: number
  truncated?: boolean
  circular?: boolean
  custom?: boolean
}

export interface LabTestResult {
  kind: 'test'
  id: string
  name: string
  suite?: string
  status: 'passed' | 'failed'
  durationMs: number
  line?: number
  error?: string
  expected?: string
  actual?: string
}

export interface LabBenchResult {
  kind: 'bench'
  id: string
  name: string
  line?: number
  iterations: number
  warmupIterations: number
  totalMs: number
  opsPerSec: number
  meanMs: number
  p50Ms: number
  p95Ms: number
  minMs: number
  maxMs: number
  memoryBytes?: number
  error?: string
}

export type LabRecord = LabTestResult | LabBenchResult

export interface CompileRequest {
  code: string
  language: Language
  cwd: string
  runtime: Runtime
}

export interface RunLocation {
  line: number
  column: number
  length: number
}

export interface CompilePayload {
  ok: boolean
  code?: string
  native?: boolean
  error?: {
    title: string
    text: string
    location?: RunLocation
  }
}

export type RunEvent =
  | { kind: 'started'; runId: string }
  | {
      kind: 'console'
      runId: string
      level: LogLevel
      text: string
      timestamp: number
      line?: number
      inspect?: InspectNode
    }
  | {
      kind: 'result'
      runId: string
      text: string
      durationMs: number
      line?: number
      inspect?: InspectNode
    }
  | { kind: 'lab'; runId: string; record: LabRecord }
  | {
      kind: 'timeline'
      runId: string
      line?: number
      status: 'ok' | 'error'
      durationMs: number
      text?: string
    }
  | { kind: 'clear'; runId: string }
  | { kind: 'dom'; runId: string; html: string }
  | {
      kind: 'error'
      runId: string
      title: string
      text: string
      durationMs?: number
      location?: RunLocation
    }
  | { kind: 'done'; runId: string; durationMs: number }
  | { kind: 'exit'; runId: string; code: number | null }

export interface AppInfo {
  version: string
  tauri: string
  node: string
  webview: string
  cwd: string
  platform: string
}

export interface PackageInfo {
  name: string
  version: string
  kind: 'dependency' | 'devDependency'
}

export interface PackageOperationRequest {
  jobId: string
  cwd: string
  action: 'install' | 'uninstall'
  spec: string
  allowScripts?: boolean
  npmPath?: string
  npmrc?: string
}

export type PackageEvent =
  | {
      kind: 'started'
      jobId: string
      action: 'install' | 'uninstall'
      spec: string
    }
  | { kind: 'output'; jobId: string; stream: 'stdout' | 'stderr'; text: string }
  | {
      kind: 'done'
      jobId: string
      ok: boolean
      packages: PackageInfo[]
      error?: string
    }

export interface AiMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AiChatRequest {
  provider: 'openai' | 'anthropic'
  providerId?: string
  apiKey?: string
  apiKeyRequired?: boolean
  baseUrl: string
  model: string
  messages: AiMessage[]
  system?: string
}

export interface AiModelsRequest {
  provider: 'openai' | 'anthropic'
  providerId?: string
  apiKey?: string
  apiKeyRequired?: boolean
  baseUrl: string
}

export interface UpdateCheckResult {
  configured: boolean
  source?: 'feed' | 'github' | 'none'
  currentVersion: string
  latestVersion?: string
  newer: boolean
  url?: string
  releaseUrl?: string
  notes?: string
  publishedAt?: string
  autoInstall?: boolean
  sha256?: string
  message: string
}

export interface UpdateNotification {
  version: string
  notes?: string
  url?: string
  releaseUrl?: string
}

export interface UpdateDownloadRequest {
  url: string
  sha256?: string
}

export interface UpdateDownloadProgress {
  received: number
  total: number
  percent: number
}

export interface UpdateDownloadResult {
  filePath?: string
  launched: boolean
  openedExternally?: boolean
}

export type MenuAction = 'quit' | 'minimize' | 'toggleFullScreen' | 'bringToFront'

export interface OpenFileResult {
  path: string
  name: string
  content: string
}

export interface SaveFileRequest {
  path?: string
  suggestedName: string
  content: string
}

export interface SaveFileResult {
  path: string
  name: string
}

export interface TypeFile {
  path: string
  content: string
}

export interface TypeBundle {
  files: TypeFile[]
  packages: string[]
  missing: string[]
  truncated: boolean
}

export interface TypeRequest {
  cwd: string
  code: string
}

export interface WorkspacePreview {
  packageJson?: string
  packageLock?: string
  packageManager?: string
}

export interface JsSandboxApi {
  getAppInfo(): Promise<AppInfo>
  run(request: RunRequest): Promise<{ runId: string }>
  cancel(): Promise<void>
  compile(request: CompileRequest): Promise<CompilePayload>
  pickDirectory(): Promise<string | null>
  onRunEvent(listener: (event: RunEvent) => void): () => void
  listPackages(cwd: string): Promise<PackageInfo[]>
  startPackageOperation(
    request: PackageOperationRequest
  ): Promise<{ jobId: string }>
  cancelPackageOperation(jobId: string): Promise<void>
  onPackageEvent(listener: (event: PackageEvent) => void): () => void
  hasApiKey(providerId?: string): Promise<boolean>
  setApiKey(providerId: string, key: string): Promise<void>
  clearApiKey(providerId: string): Promise<void>
  aiChat(request: AiChatRequest): Promise<{ text: string }>
  aiModels(request: AiModelsRequest): Promise<{ models: string[] }>
  checkUpdates(feed?: string): Promise<UpdateCheckResult>
  notifyUpdate(notification: UpdateNotification): Promise<boolean>
  onUpdateNotificationClick(listener: () => void): () => void
  downloadUpdate(request: UpdateDownloadRequest): Promise<UpdateDownloadResult>
  onUpdateDownloadProgress(
    listener: (progress: UpdateDownloadProgress) => void
  ): () => void
  openExternal(url: string): Promise<void>
  menuAction(action: MenuAction): Promise<void>
  openFile(): Promise<OpenFileResult | null>
  saveFile(request: SaveFileRequest): Promise<SaveFileResult | null>
  readFilePath(path: string): Promise<OpenFileResult>
  workspacePreview(cwd: string): Promise<WorkspacePreview>
  revealPath(path: string): Promise<void>
  loadTypes(request: TypeRequest): Promise<TypeBundle>
}
