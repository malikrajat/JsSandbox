import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function findExecutable(root) {
  const candidates = [
    process.env.JSSANDBOX_EXE,
    join(root, 'src-tauri', 'target', 'release', 'jssandbox.exe'),
    join(root, 'src-tauri', 'target', 'release', 'JsSandbox.exe'),
    join(root, 'src-tauri', 'target', 'debug', 'jssandbox.exe'),
    join(root, 'src-tauri', 'target', 'debug', 'JsSandbox.exe')
  ].filter(Boolean)
  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      server.close(() => resolve(address.port))
    })
  })
}

async function waitForCdp(port, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`)
      if (response.ok) return
    } catch {
      // The WebView is still starting.
    }
    await sleep(250)
  }
  throw new Error('WebView2 did not expose its debugging endpoint in time.')
}

function killTree(child) {
  if (!child || child.exitCode !== null) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true
    })
    return
  }
  try {
    child.kill('SIGTERM')
  } catch {
    // Already gone.
  }
}

export async function launchApp(options = {}) {
  const root = process.cwd()
  const executable = options.executablePath ?? findExecutable(root)
  if (!executable) {
    throw new Error(
      'The JsSandbox executable was not found. Run "npm run build:debug" first, or set JSSANDBOX_EXE.'
    )
  }

  const port = await freePort()
  const existing = process.env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS ?? ''
  const debugging = `--remote-debugging-port=${port}`
  const env = {
    ...process.env,
    ...options.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: [existing, debugging].filter(Boolean).join(' ')
  }

  const child = spawn(executable, options.args ?? [], {
    cwd: options.cwd ?? root,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: false
  })
  child.stdout.on('data', () => {})
  child.stderr.on('data', (chunk) => {
    if (env.JSSANDBOX_DEBUG === '1') process.stderr.write(`[app] ${chunk}`)
  })

  let browser
  try {
    const startupTimeout = Math.max(options.timeout ?? 60_000, 60_000)
    await waitForCdp(port, startupTimeout)
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
      timeout: startupTimeout
    })

    let page = null
    const deadline = Date.now() + startupTimeout
    while (!page && Date.now() < deadline) {
      const pages = browser.contexts().flatMap((context) => context.pages())
      page =
        pages.find((entry) =>
          /tauri\.localhost|127\.0\.0\.1:5173|localhost:5173/.test(entry.url())
        ) ??
        pages.find((entry) => entry.url() !== 'about:blank') ??
        pages[0] ??
        null
      if (!page) await sleep(200)
    }
    if (!page) throw new Error('The Tauri main window did not load.')
    page.setDefaultTimeout(options.timeout ?? 30_000)
    await page.waitForLoadState('domcontentloaded').catch(() => {})

    return {
      page,
      firstWindow: async () => page,
      windows: () => [page],
      process: () => child,
      close: async () => {
        try {
          await browser?.close()
        } catch {
          // The window may already be gone.
        }
        killTree(child)
        await Promise.race([new Promise((resolve) => child.once('exit', resolve)), sleep(5_000)])
      }
    }
  } catch (error) {
    try {
      await browser?.close()
    } catch {
      // Ignore cleanup failures.
    }
    killTree(child)
    throw error
  }
}

export { sleep }
