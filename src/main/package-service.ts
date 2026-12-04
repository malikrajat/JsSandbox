import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import type { WebContents } from 'electron'
import type {
  PackageEvent,
  PackageInfo,
  PackageOperationRequest
} from '../shared/types'

const MAX_OUTPUT = 200_000
const OPERATION_TIMEOUT_MS = 5 * 60_000

interface ActiveOperation {
  jobId: string
  child: ChildProcess | null
  sender: WebContents
  timeout: NodeJS.Timeout | null
  output: string
  finished: boolean
  npmrcDir: string | null
}

interface NpmRuntime {
  command: string
  npmCli: string
  nodePath: string | null
  env: NodeJS.ProcessEnv
}

function isDirectory(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isDirectory()
  } catch {
    return false
  }
}

function findNpmCli(explicitPath?: string): string | null {
  const candidates: string[] = []
  const add = (path: string | undefined | null) => {
    if (path) candidates.push(path)
  }

  if (explicitPath) {
    const value = explicitPath.trim().replace(/^"(.*)"$/, '$1')
    if (value) {
      add(value)
      if (isDirectory(value)) {
        add(join(value, 'node_modules', 'npm', 'bin', 'npm-cli.js'))
        add(join(value, 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'))
      } else if (/npm(\.cmd|\.exe)?$/i.test(value)) {
        const directory = dirname(value)
        add(join(directory, 'node_modules', 'npm', 'bin', 'npm-cli.js'))
      } else if (value.endsWith('.js')) {
        add(value)
      }
    }
  }

  for (const directory of (process.env.PATH ?? '').split(delimiter)) {
    if (!directory) continue
    add(join(directory, 'node_modules', 'npm', 'bin', 'npm-cli.js'))
    add(join(directory, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'))
  }

  add(
    process.env.NVM_SYMLINK
      ? join(process.env.NVM_SYMLINK, 'node_modules', 'npm', 'bin', 'npm-cli.js')
      : undefined
  )
  add(
    process.env.ProgramFiles
      ? join(process.env.ProgramFiles, 'nodejs', 'node_modules', 'npm', 'bin', 'npm-cli.js')
      : undefined
  )
  add(
    process.env['ProgramFiles(x86)']
      ? join(
          process.env['ProgramFiles(x86)'],
          'nodejs',
          'node_modules',
          'npm',
          'bin',
          'npm-cli.js'
        )
      : undefined
  )
  add(
    process.env.LOCALAPPDATA
      ? join(
          process.env.LOCALAPPDATA,
          'Programs',
          'nodejs',
          'node_modules',
          'npm',
          'bin',
          'npm-cli.js'
        )
      : undefined
  )
  add('/usr/local/lib/node_modules/npm/bin/npm-cli.js')
  add('/usr/lib/node_modules/npm/bin/npm-cli.js')
  add('/opt/homebrew/lib/node_modules/npm/bin/npm-cli.js')

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return null
}

function findNode(npmCli: string): string | null {
  // <prefix>/node_modules/npm/bin/npm-cli.js -> <prefix>
  const prefix = resolve(dirname(npmCli), '..', '..', '..')
  const candidates = [
    join(prefix, process.platform === 'win32' ? 'node.exe' : 'node'),
    join(prefix, 'bin', process.platform === 'win32' ? 'node.exe' : 'node')
  ]

  for (const directory of (process.env.PATH ?? '').split(delimiter)) {
    if (!directory) continue
    candidates.push(join(directory, process.platform === 'win32' ? 'node.exe' : 'node'))
  }

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return null
}

function resolveNpmRuntime(explicitPath?: string): NpmRuntime {
  const npmCli = findNpmCli(explicitPath)
  if (!npmCli) {
    throw new Error(
      'npm could not be found. Install Node.js (which includes npm) from https://nodejs.org, or set a custom npm-cli.js path in Settings → Packages.'
    )
  }

  const nodePath = findNode(npmCli)
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_update_notifier: 'false',
    npm_config_yes: 'true'
  }

  if (nodePath) {
    const nodeDirectory = dirname(nodePath)
    env.PATH = `${nodeDirectory}${delimiter}${process.env.PATH ?? ''}`
    env.npm_node_execpath = nodePath
  } else {
    env.ELECTRON_RUN_AS_NODE = '1'
  }

  return {
    command: nodePath ?? process.execPath,
    npmCli,
    nodePath,
    env
  }
}

function validateSpec(request: PackageOperationRequest): string {
  const spec = request.spec.trim()
  if (!spec) throw new Error('Enter a package name.')
  if (spec.length > 214) throw new Error('That package name is too long.')
  if (/\s/.test(spec) || spec.startsWith('-')) {
    throw new Error('Invalid package name.')
  }
  if (
    !/^(?:@[a-z0-9._~-]+\/)?[a-z0-9._~-]+(?:@[a-z0-9._~^<>=|*.-]+)?$/i.test(spec)
  ) {
    throw new Error('Use a package name such as "zod", "@scope/name", or "zod@3".')
  }
  if (request.action === 'uninstall' && spec.lastIndexOf('@') > 0) {
    throw new Error('Uninstall accepts a package name without a version.')
  }
  return spec
}

async function readPackageJson(cwd: string): Promise<Record<string, unknown> | null> {
  try {
    const raw = await readFile(join(cwd, 'package.json'), 'utf8')
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

async function ensurePackageJson(cwd: string): Promise<void> {
  if (await readPackageJson(cwd)) return
  await writeFile(
    join(cwd, 'package.json'),
    `${JSON.stringify(
      { name: 'jssandbox-workspace', version: '1.0.0', private: true },
      null,
      2
    )}\n`,
    'utf8'
  )
}

function dependencyMap(pkg: Record<string, unknown> | null, key: string): Record<string, string> {
  const value = pkg?.[key]
  if (!value || typeof value !== 'object') return {}
  const result: Record<string, string> = {}
  for (const [name, version] of Object.entries(value as Record<string, unknown>)) {
    if (typeof version === 'string') result[name] = version
  }
  return result
}

function packagesFrom(pkg: Record<string, unknown> | null): PackageInfo[] {
  const dependencies = dependencyMap(pkg, 'dependencies')
  const devDependencies = dependencyMap(pkg, 'devDependencies')
  return [
    ...Object.entries(dependencies).map(([name, version]) => ({
      name,
      version,
      kind: 'dependency' as const
    })),
    ...Object.entries(devDependencies).map(([name, version]) => ({
      name,
      version,
      kind: 'devDependency' as const
    }))
  ].sort((a, b) => a.name.localeCompare(b.name))
}

export class PackageService {
  private active: ActiveOperation | null = null

  async list(cwd: string): Promise<PackageInfo[]> {
    if (!cwd) return []
    return packagesFrom(await readPackageJson(cwd))
  }

  start(request: PackageOperationRequest, sender: WebContents): string {
    if (this.active) {
      throw new Error('Another npm operation is already running.')
    }

    const spec = validateSpec(request)
    const jobId =
      typeof request.jobId === 'string' && request.jobId.length > 0 && request.jobId.length <= 120
        ? request.jobId
        : randomUUID()
    const active: ActiveOperation = {
      jobId,
      child: null,
      sender,
      timeout: null,
      output: '',
      finished: false,
      npmrcDir: null
    }
    this.active = active

    const send = (event: PackageEvent) => {
      if (!sender.isDestroyed()) sender.send('package:event', event)
    }

    send({
      kind: 'started',
      jobId,
      action: request.action,
      spec
    })

    void this.execute(active, request, spec, send)
    return jobId
  }

  cancel(jobId?: string): void {
    const active = this.active
    if (!active) return
    if (jobId && active.jobId !== jobId) return
    this.finish(active, false, [], 'The npm operation was cancelled.')
  }

  dispose(): void {
    this.cancel()
  }

  private async execute(
    active: ActiveOperation,
    request: PackageOperationRequest,
    spec: string,
    send: (event: PackageEvent) => void
  ): Promise<void> {
    try {
      const cwdInfo = await stat(request.cwd)
      if (!cwdInfo.isDirectory()) throw new Error(`Not a directory: ${request.cwd}`)
      if (active.finished) return
      await ensurePackageJson(request.cwd)
      if (active.finished) return

      const runtime = resolveNpmRuntime(request.npmPath)
      const args = [runtime.npmCli, request.action, spec, '--no-audit', '--no-fund']
      if (request.action === 'install' && request.allowScripts !== true) {
        args.push('--ignore-scripts')
      }

      if (request.npmrc?.trim()) {
        const npmrcDir = await mkdtemp(join(tmpdir(), 'jssandbox-npmrc-'))
        active.npmrcDir = npmrcDir
        const npmrcPath = join(npmrcDir, '.npmrc')
        await writeFile(npmrcPath, request.npmrc, { encoding: 'utf8', mode: 0o600 })
        args.push('--userconfig', npmrcPath)
      }

      const child = spawn(runtime.command, args, {
        cwd: request.cwd,
        env: runtime.env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      })
      active.child = child

      active.timeout = setTimeout(() => {
        if (active.finished) return
        this.finish(active, false, [], 'The npm operation timed out after 5 minutes.')
      }, OPERATION_TIMEOUT_MS)

      const onData = (stream: 'stdout' | 'stderr') => (chunk: Buffer | string) => {
        const text = chunk.toString()
        if (!text) return
        if (active.output.length < MAX_OUTPUT) {
          active.output = (active.output + text).slice(0, MAX_OUTPUT)
        }
        send({ kind: 'output', jobId: active.jobId, stream, text })
      }

      child.stdout?.on('data', onData('stdout'))
      child.stderr?.on('data', onData('stderr'))

      child.on('error', (error) => {
        if (active.finished) return
        this.finish(active, false, [], error.message)
      })

      child.on('close', (code) => {
        void (async () => {
          if (active.finished) return
          const packages = await this.list(request.cwd)
          if (code === 0) {
            this.finish(active, true, packages)
          } else {
            this.finish(
              active,
              false,
              packages,
              `npm exited with code ${code ?? 'unknown'}.\n\n${active.output.slice(-4_000)}`
            )
          }
        })()
      })
    } catch (error) {
      this.finish(active, false, [], error instanceof Error ? error.message : String(error))
    }
  }

  private finish(
    active: ActiveOperation,
    ok: boolean,
    packages: PackageInfo[],
    error?: string
  ): void {
    if (active.finished) return
    active.finished = true
    if (active.timeout) {
      clearTimeout(active.timeout)
      active.timeout = null
    }

    if (active.npmrcDir) {
      const directory = active.npmrcDir
      active.npmrcDir = null
      void rm(directory, { recursive: true, force: true }).catch(() => undefined)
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

    if (this.active === active) this.active = null
    if (!active.sender.isDestroyed()) {
      active.sender.send('package:event', {
        kind: 'done',
        jobId: active.jobId,
        ok,
        packages,
        error
      } satisfies PackageEvent)
    }
  }
}
