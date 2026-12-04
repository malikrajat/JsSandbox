import { utilityProcess, type UtilityProcess, type WebContents } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  CompilePayload,
  CompileRequest,
  RunEvent,
  RunLocation,
  RunRequest
} from '../shared/types'
import { compileSnippet } from './compiler'

const TIMEOUT_MS = Math.max(1_000, Number(process.env.JSSANDBOX_TIMEOUT_MS) || 20_000)
const IDLE_KILL_MS = 60_000

const BLOCKED_ENV = new Set([
  'ELECTRON_RUN_AS_NODE',
  'ELECTRON_NO_ATTACH_CONSOLE',
  'NODE_OPTIONS',
  'JSSANDBOX_FILE',
  'JSSANDBOX_CWD'
])

function sanitizeEnv(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  const source = value as Record<string, unknown>
  const result: Record<string, string> = {}
  let count = 0

  for (const [key, entry] of Object.entries(source)) {
    if (count >= 100) break
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue
    if (BLOCKED_ENV.has(key)) continue
    if (typeof entry !== 'string' || entry.length > 16_384) continue
    result[key] = entry
    count += 1
  }

  return result
}

interface ActiveRun {
  runId: string
  generation: number
  startedAt: number
  finished: boolean
  file: string | null
  sender: WebContents
  child: UtilityProcess | null
  timeout: NodeJS.Timeout | null
  idle: NodeJS.Timeout | null
}

interface RunnerMessage {
  type?: unknown
  [key: string]: unknown
}

export class RunService {
  private active: ActiveRun | null = null
  private generation = 0
  private cleanedNativeDirs = new Set<string>()

  constructor(
    private readonly runnerPath: string,
    private readonly cacheDir: string,
    private readonly nodePaths: string[] = []
  ) {}

  async prepare(): Promise<void> {
    await mkdir(this.cacheDir, { recursive: true })
    try {
      const entries = await readdir(this.cacheDir)
      await Promise.all(
        entries
          .filter((name) => /^run-.*\.mjs$/.test(name))
          .map((name) => unlink(join(this.cacheDir, name)).catch(() => undefined))
      )
    } catch {
      // A cache we cannot inspect is not fatal.
    }
  }

  start(request: RunRequest, sender: WebContents): string {
    this.generation += 1
    this.debug('start requested', { language: request.language, cwd: request.cwd, length: request.code.length })
    if (this.active) {
      this.stopChild(this.active)
      this.active = null
    }

    const runId = randomUUID()
    const active: ActiveRun = {
      runId,
      generation: this.generation,
      startedAt: performance.now(),
      finished: false,
      file: null,
      sender,
      child: null,
      timeout: null,
      idle: null
    }
    this.active = active
    this.debug('run started', runId)
    this.emit(active, { kind: 'started', runId })
    void this.execute(active, request)
    return runId
  }

  cancel(): void {
    this.generation += 1
    const active = this.active
    this.active = null
    if (active) this.stopChild(active)
  }

  async compile(request: CompileRequest): Promise<CompilePayload> {
    try {
      if (!request || typeof request.code !== 'string' || typeof request.language !== 'string') {
        throw new Error('The compile request is malformed.')
      }
      if (request.code.length > 2_000_000) {
        throw new Error('This snippet is too large. Keep it under 2 MB.')
      }
      const cwdInfo = await stat(request.cwd)
      if (!cwdInfo.isDirectory()) throw new Error(`Not a directory: ${request.cwd}`)

      const compiled = await compileSnippet(request.code, request.language, request.cwd, {
        nodePaths: this.nodePaths,
        runtime: request.runtime
      })

      if (!compiled.ok) {
        return { ok: false, error: compiled.error }
      }
      return { ok: true, code: compiled.code }
    } catch (error) {
      return {
        ok: false,
        error: {
          title: 'Compile error',
          text: error instanceof Error ? error.message : String(error)
        }
      }
    }
  }

  dispose(): void {
    this.cancel()
  }

  private isCurrent(active: ActiveRun): boolean {
    return this.active === active && active.generation === this.generation
  }

  private async cleanupNativeFiles(cwd: string): Promise<void> {
    if (this.cleanedNativeDirs.has(cwd)) return
    this.cleanedNativeDirs.add(cwd)
    try {
      const entries = await readdir(cwd)
      await Promise.all(
        entries
          .filter((name) => /^\.jssandbox-run-[0-9a-f-]{36}\.mjs$/i.test(name))
          .map((name) => unlink(join(cwd, name)).catch(() => undefined))
      )
    } catch {
      // The workspace may not be readable; the next run will try again.
      this.cleanedNativeDirs.delete(cwd)
    }
  }

  private async execute(active: ActiveRun, request: RunRequest): Promise<void> {
    try {
      if (!request || typeof request.code !== 'string' || typeof request.language !== 'string') {
        throw new Error('The run request is malformed.')
      }
      if (request.code.length > 2_000_000) {
        throw new Error('This snippet is too large. Keep it under 2 MB.')
      }

      const cwdInfo = await stat(request.cwd)
      if (!cwdInfo.isDirectory()) {
        throw new Error(`Not a directory: ${request.cwd}`)
      }
      if (!this.isCurrent(active)) return
      await this.cleanupNativeFiles(request.cwd)

      const compiled = await compileSnippet(request.code, request.language, request.cwd, {
        nodePaths: this.nodePaths,
        runtime: request.runtime ?? 'node'
      })
      if (!this.isCurrent(active)) return

      if (!compiled.ok) {
        this.debug('compile failed', active.runId, compiled.error.text.slice(0, 160))
        this.emit(active, {
          kind: 'error',
          runId: active.runId,
          title: compiled.error.title,
          text: compiled.error.text,
          durationMs: this.elapsed(active),
          location: compiled.error.location
        })
        this.finish(active)
        return
      }

      const file = compiled.native
        ? join(request.cwd, `.jssandbox-run-${active.runId}.mjs`)
        : join(this.cacheDir, `run-${active.runId}.mjs`)
      await writeFile(file, compiled.code, 'utf8')
      if (!this.isCurrent(active)) return

      active.file = file
      this.spawn(active, request.cwd, file, sanitizeEnv(request.env), request)
    } catch (error) {
      if (!this.isCurrent(active)) return
      this.emit(active, {
        kind: 'error',
        runId: active.runId,
        title: 'Run failed',
        text: error instanceof Error ? error.message : String(error),
        durationMs: this.elapsed(active)
      })
      this.finish(active)
    }
  }

  private spawn(
    active: ActiveRun,
    cwd: string,
    file: string,
    userEnv: Record<string, string>,
    request: RunRequest
  ): void {
    let child: UtilityProcess
    try {
      child = utilityProcess.fork(this.runnerPath, [], {
        cwd,
        serviceName: 'JsSandbox Runner',
        stdio: 'pipe',
        execArgv: ['--enable-source-maps'],
        env: {
          ...process.env,
          ...userEnv,
          JSSANDBOX_FILE: file,
          JSSANDBOX_CWD: cwd,
          JSSANDBOX_HYBRID: request.runtime === 'hybrid' ? '1' : '0',
          JSSANDBOX_SHOW_UNDEFINED: request.showUndefined ? '1' : '0',
          JSSANDBOX_APP_NODE_MODULES: this.nodePaths[0] ?? ''
        }
      })
    } catch (error) {
      this.emit(active, {
        kind: 'error',
        runId: active.runId,
        title: 'Runner failed to start',
        text: error instanceof Error ? error.message : String(error),
        durationMs: this.elapsed(active)
      })
      this.finish(active)
      return
    }

    active.child = child

    child.stdout?.on('data', (chunk: Buffer | string) => {
      const text = chunk.toString()
      if (text.trim().length > 0) this.emitConsole(active, 'log', text)
    })
    child.stderr?.on('data', (chunk: Buffer | string) => {
      const text = chunk.toString()
      if (text.trim().length > 0) this.emitConsole(active, 'warn', text)
    })

    child.on('message', (message: RunnerMessage) => {
      this.onMessage(active, message)
    })

    child.on('exit', (code) => {
      if (active.child !== child) return
      active.child = null
      if (!active.finished) {
        this.emit(active, {
          kind: 'error',
          runId: active.runId,
          title: 'Runner stopped',
          text: `The code runner exited unexpectedly${
            typeof code === 'number' ? ` with code ${code}` : ''
          } before the snippet finished.`,
          durationMs: this.elapsed(active)
        })
        this.finish(active)
      }
    })

    child.on('error', (type, location) => {
      if (active.child !== child) return
      this.emit(active, {
        kind: 'error',
        runId: active.runId,
        title: 'Runner error',
        text: `${type}${location ? ` at ${location}` : ''}`,
        durationMs: this.elapsed(active)
      })
      this.finish(active)
    })

    active.timeout = request.loopProtection === false
      ? null
      : setTimeout(() => {
          if (!this.isCurrent(active) || active.finished) return
          this.emit(active, {
            kind: 'error',
            runId: active.runId,
            title: 'Execution timed out',
            text: `The snippet was still running after ${Math.round(
              TIMEOUT_MS / 1000
            )} seconds and was stopped.\n\nThis usually means an infinite loop, an unresolved promise, or a long-running task.`,
            durationMs: this.elapsed(active)
          })
          this.finish(active)
          this.stopChild(active)
        }, TIMEOUT_MS)
  }

  private onMessage(active: ActiveRun, message: RunnerMessage): void {
    if (!this.isCurrent(active) || !message || typeof message !== 'object') return
    this.debug('message', active.runId, message.type)

    switch (message.type) {
      case 'console': {
        const level = message.level
        if (
          level === 'log' ||
          level === 'info' ||
          level === 'warn' ||
          level === 'error' ||
          level === 'debug' ||
          level === 'trace'
        ) {
          this.emit(active, {
            kind: 'console',
            runId: active.runId,
            level,
            text: String(message.text ?? ''),
            timestamp: Number(message.timestamp ?? Date.now())
          })
        }
        break
      }
      case 'clear':
        this.emit(active, { kind: 'clear', runId: active.runId })
        break
      case 'dom':
        this.emit(active, {
          kind: 'dom',
          runId: active.runId,
          html: String(message.html ?? '')
        })
        break
      case 'result':
        this.emit(active, {
          kind: 'result',
          runId: active.runId,
          text: String(message.text ?? ''),
          durationMs: this.elapsed(active),
          line:
            typeof message.line === 'number' && Number.isFinite(message.line)
              ? message.line
              : undefined
        })
        break
      case 'error':
        this.emit(active, {
          kind: 'error',
          runId: active.runId,
          title: String(message.title ?? 'Runtime error'),
          text: String(message.text ?? ''),
          durationMs: this.elapsed(active),
          location: this.toLocation(message.location)
        } as RunEvent)
        break
      case 'finished':
        this.finish(active)
        break
      default:
        break
    }
  }

  private emitConsole(active: ActiveRun, level: 'log' | 'warn', text: string): void {
    if (!this.isCurrent(active)) return
    this.emit(active, {
      kind: 'console',
      runId: active.runId,
      level,
      text,
      timestamp: Date.now()
    })
  }

  private finish(active: ActiveRun): void {
    if (active.finished) return
    active.finished = true
    if (active.timeout) {
      clearTimeout(active.timeout)
      active.timeout = null
    }

    this.emit(active, {
      kind: 'done',
      runId: active.runId,
      durationMs: this.elapsed(active)
    })

    this.scheduleIdle(active)
  }

  private scheduleIdle(active: ActiveRun): void {
    if (active.idle) clearTimeout(active.idle)
    active.idle = setTimeout(() => {
      if (this.active !== active) return
      this.stopChild(active)
      this.active = null
    }, IDLE_KILL_MS)
  }

  private stopChild(active: ActiveRun): void {
    if (active.timeout) {
      clearTimeout(active.timeout)
      active.timeout = null
    }
    if (active.idle) {
      clearTimeout(active.idle)
      active.idle = null
    }

    const child = active.child
    active.child = null
    if (child) {
      try {
        child.kill()
      } catch {
        // Already gone.
      }
    }

    if (active.file) {
      const file = active.file
      active.file = null
      void unlink(file).catch(() => undefined)
    }
  }

  private elapsed(active: ActiveRun): number {
    return Math.max(0, Math.round(performance.now() - active.startedAt))
  }

  private emit(active: ActiveRun, event: RunEvent): void {
    this.debug('emit', event.kind, active.runId)
    if (active.sender.isDestroyed()) return
    active.sender.send('run:event', event)
  }

  private debug(...values: unknown[]): void {
    if (process.env.JSSANDBOX_DEBUG === '1') {
      console.log('[jssandbox]', ...values)
    }
  }

  private toLocation(value: unknown): RunLocation | undefined {
    if (!value || typeof value !== 'object') return undefined
    const location = value as Record<string, unknown>
    if (typeof location.line !== 'number' || typeof location.column !== 'number') {
      return undefined
    }
    return {
      line: location.line,
      column: location.column,
      length: typeof location.length === 'number' ? location.length : 1
    }
  }
}
