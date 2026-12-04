import { app, shell } from 'electron'
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, unlink } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type {
  UpdateCheckResult,
  UpdateDownloadProgress,
  UpdateDownloadRequest,
  UpdateDownloadResult
} from '../shared/types'

const FALLBACK_REPOSITORY = 'malikrajat/JSandbox'
const DEFAULT_GITHUB_API = 'https://api.github.com'
const CHECK_TIMEOUT_MS = 15_000
const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000
const MAX_DOWNLOAD_BYTES = 600 * 1024 * 1024

interface GitHubAsset {
  name?: unknown
  browser_download_url?: unknown
}

interface GitHubRelease {
  tag_name?: unknown
  name?: unknown
  html_url?: unknown
  body?: unknown
  published_at?: unknown
  created_at?: unknown
  assets?: unknown
}

function compareVersions(a: string, b: string): number {
  const parse = (value: string) => {
    const cleaned = value.replace(/^v/i, '').trim()
    const [core, prerelease = ''] = cleaned.split('-', 2)
    return {
      core: core.split('.').map((part) => Number.parseInt(part, 10) || 0),
      prerelease: prerelease ? prerelease.split('.') : []
    }
  }
  const left = parse(a)
  const right = parse(b)
  const length = Math.max(left.core.length, right.core.length)
  for (let index = 0; index < length; index += 1) {
    const difference = (left.core[index] ?? 0) - (right.core[index] ?? 0)
    if (difference !== 0) return difference
  }
  if (left.prerelease.length === 0 && right.prerelease.length === 0) return 0
  if (left.prerelease.length === 0) return 1
  if (right.prerelease.length === 0) return -1
  const prereleaseLength = Math.max(left.prerelease.length, right.prerelease.length)
  for (let index = 0; index < prereleaseLength; index += 1) {
    const leftPart = left.prerelease[index]
    const rightPart = right.prerelease[index]
    if (leftPart === undefined) return -1
    if (rightPart === undefined) return 1
    if (leftPart === rightPart) continue
    const leftNumber = /^\d+$/.test(leftPart) ? Number(leftPart) : null
    const rightNumber = /^\d+$/.test(rightPart) ? Number(rightPart) : null
    if (leftNumber !== null && rightNumber !== null) return leftNumber - rightNumber
    if (leftNumber !== null) return -1
    if (rightNumber !== null) return 1
    return leftPart.localeCompare(rightPart)
  }
  return 0
}

function safeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const candidate = value.trim()
  if (!candidate || candidate.length > 4096) return undefined
  try {
    const url = new URL(candidate)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : undefined
  } catch {
    return undefined
  }
}

function normalizeRepository(value: string): string | null {
  const trimmed = value.trim().replace(/\.git$/i, '')
  if (!trimmed) return null

  const apiMatch = trimmed.match(
    /api\.github\.com\/repos\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i
  )
  if (apiMatch) return `${apiMatch[1]}/${apiMatch[2]}`

  const webMatch = trimmed.match(
    /(?:^|\/\/|\.)github\.com[/:]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i
  )
  if (webMatch) return `${webMatch[1]}/${webMatch[2]}`

  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/)
  if (slugMatch) return `${slugMatch[1]}/${slugMatch[2]}`

  return null
}

function githubApiBase(): string {
  const configured = (process.env.JSSANDBOX_GITHUB_API_URL ?? '').trim()
  const base = safeHttpUrl(configured) ?? DEFAULT_GITHUB_API
  return base.replace(/\/+$/, '')
}

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'user-agent': `JsSandbox/${app.getVersion()}`
  }
  const token = (process.env.JSSANDBOX_GITHUB_TOKEN ?? '').trim()
  if (token) headers.authorization = `Bearer ${token}`
  return headers
}

async function configuredRepository(): Promise<string | null> {
  const fromEnv = normalizeRepository(process.env.JSSANDBOX_UPDATE_REPO ?? '')
  if (fromEnv) return fromEnv

  try {
    const raw = await readFile(join(app.getAppPath(), 'package.json'), 'utf8')
    const manifest = JSON.parse(raw) as {
      repository?: string | { url?: unknown }
    }
    const repository =
      typeof manifest.repository === 'string'
        ? manifest.repository
        : typeof manifest.repository?.url === 'string'
          ? manifest.repository.url
          : ''
    const fromManifest = normalizeRepository(repository)
    if (fromManifest) return fromManifest
  } catch {
    // Fall back to the repository this build was configured for.
  }

  return FALLBACK_REPOSITORY
}

function platformAssetPatterns(): RegExp[] {
  if (process.platform === 'win32') {
    return [/setup.*\.exe$/i, /\.exe$/i]
  }
  if (process.platform === 'darwin') {
    return [/\.dmg$/i, /\.zip$/i]
  }
  return [/\.appimage$/i, /\.deb$/i, /\.tar\.gz$/i]
}

function isWindowsInstaller(value: string | undefined): boolean {
  if (!value || process.platform !== 'win32') return false
  try {
    return /\.exe$/i.test(new URL(value).pathname)
  } catch {
    return false
  }
}

function formatPublishedAt(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value.trim().slice(0, 64)
  return date.toISOString().slice(0, 10)
}

function releaseNotes(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const notes = value.trim().slice(0, 8000)
  return notes || undefined
}

function selectAsset(assets: unknown): { name: string; url: string } | null {
  if (!Array.isArray(assets)) return null
  const usable = assets
    .map((asset) => asset as GitHubAsset)
    .map((asset) => ({
      name: typeof asset.name === 'string' ? asset.name : '',
      url: safeHttpUrl(asset.browser_download_url)
    }))
    .filter((asset): asset is { name: string; url: string } => Boolean(asset.url))

  for (const pattern of platformAssetPatterns()) {
    const match = usable.find((asset) => pattern.test(asset.name))
    if (match) return match
  }
  return null
}

async function checkGitHubRelease(repository: string): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion()
  const endpoint = `${githubApiBase()}/repos/${repository}/releases/latest`
  const response = await fetch(endpoint, {
    headers: githubHeaders(),
    signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)
  })

  if (response.status === 404) {
    return {
      configured: true,
      source: 'github',
      currentVersion,
      newer: false,
      message: `No published releases were found for ${repository} yet.`
    }
  }
  if (response.status === 403 || response.status === 429) {
    const reset = Number(response.headers.get('x-ratelimit-reset'))
    const retry = Number.isFinite(reset) && reset > 0
      ? new Date(reset * 1000).toLocaleTimeString()
      : 'later'
    throw new Error(
      `GitHub's release service rate-limited the check. Try again after ${retry}.`
    )
  }
  if (!response.ok) {
    throw new Error(`GitHub releases returned HTTP ${response.status}.`)
  }

  const release = (await response.json()) as GitHubRelease
  const rawVersion =
    typeof release.tag_name === 'string' && release.tag_name.trim()
      ? release.tag_name
      : typeof release.name === 'string'
        ? release.name
        : ''
  const latestVersion = rawVersion.trim().replace(/^v/i, '').slice(0, 64)
  if (!latestVersion) {
    throw new Error('The latest GitHub release does not contain a version tag.')
  }

  const newer = compareVersions(latestVersion, currentVersion) > 0
  const asset = selectAsset(release.assets)
  const releaseUrl = safeHttpUrl(release.html_url)
  const downloadUrl = asset?.url ?? releaseUrl
  const publishedAt = formatPublishedAt(release.published_at ?? release.created_at)

  return {
    configured: true,
    source: 'github',
    currentVersion,
    latestVersion,
    newer,
    url: downloadUrl,
    releaseUrl,
    notes: releaseNotes(release.body),
    publishedAt,
    autoInstall: isWindowsInstaller(asset?.url),
    message: newer
      ? `JsSandbox ${latestVersion} is available to download from GitHub Releases.`
      : `You are using the latest available version (${currentVersion}).`
  }
}

async function checkJsonFeed(feed: string): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion()
  if (!safeHttpUrl(feed)) {
    return {
      configured: true,
      source: 'feed',
      currentVersion,
      newer: false,
      message: 'The update feed must be an http:// or https:// URL.'
    }
  }

  const response = await fetch(feed, {
    headers: {
      accept: 'application/json',
      'user-agent': `JsSandbox/${currentVersion}`
    },
    signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)
  })
  if (!response.ok) {
    throw new Error(`Update feed returned HTTP ${response.status}.`)
  }

  const payload = (await response.json()) as {
    version?: unknown
    url?: unknown
    downloadUrl?: unknown
    releaseUrl?: unknown
    html_url?: unknown
    notes?: unknown
    publishedAt?: unknown
  }
  if (typeof payload.version !== 'string' || !payload.version.trim()) {
    throw new Error('The update feed does not contain a version.')
  }

  const latestVersion = payload.version.trim().replace(/^v/i, '').slice(0, 64)
  const newer = compareVersions(latestVersion, currentVersion) > 0
  const releaseUrl = safeHttpUrl(payload.releaseUrl ?? payload.html_url)
  const downloadUrl = safeHttpUrl(payload.url ?? payload.downloadUrl) ?? releaseUrl

  return {
    configured: true,
    source: 'feed',
    currentVersion,
    latestVersion,
    newer,
    url: downloadUrl,
    releaseUrl,
    notes: releaseNotes(payload.notes),
    publishedAt: formatPublishedAt(payload.publishedAt),
    autoInstall: isWindowsInstaller(downloadUrl),
    message: newer
      ? `JsSandbox ${latestVersion} is available to download.`
      : `You are using the latest available version (${currentVersion}).`
  }
}

export async function checkForUpdates(feedOverride?: unknown): Promise<UpdateCheckResult> {
  const supplied = typeof feedOverride === 'string' ? feedOverride.trim() : ''
  const feed = supplied || (process.env.JSSANDBOX_UPDATE_FEED ?? '').trim()
  const repository = feed ? normalizeRepository(feed) : null

  try {
    if (repository) return await checkGitHubRelease(repository)

    if (feed) return await checkJsonFeed(feed)

    const fallbackRepository = await configuredRepository()
    if (fallbackRepository) return await checkGitHubRelease(fallbackRepository)

    return {
      configured: false,
      source: 'none',
      currentVersion: app.getVersion(),
      newer: false,
      message: 'No update source is configured for this build.'
    }
  } catch (error) {
    return {
      configured: true,
      source: repository ? 'github' : feed ? 'feed' : 'github',
      currentVersion: app.getVersion(),
      newer: false,
      message: error instanceof Error ? error.message : String(error)
    }
  }
}

function safeFileName(value: string): string {
  const name = basename(value)
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 120)
  return name || 'JsSandbox-Setup.exe'
}

export async function downloadUpdate(
  request: UpdateDownloadRequest,
  onProgress: (progress: UpdateDownloadProgress) => void
): Promise<UpdateDownloadResult> {
  if (!request || typeof request.url !== 'string') {
    throw new Error('Invalid update download request.')
  }
  const url = safeHttpUrl(request.url)
  if (!url) throw new Error('The update download URL is not valid.')

  if (!isWindowsInstaller(url)) {
    await shell.openExternal(url)
    return { launched: false, openedExternally: true }
  }

  const response = await fetch(url, {
    headers: { 'user-agent': `JsSandbox/${app.getVersion()}` },
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)
  })
  if (!response.ok) {
    throw new Error(`The update download returned HTTP ${response.status}.`)
  }
  if (!response.body) {
    throw new Error('The update download did not include any data.')
  }

  const declaredSize = Number(response.headers.get('content-length') ?? 0)
  if (Number.isFinite(declaredSize) && declaredSize > MAX_DOWNLOAD_BYTES) {
    throw new Error('The update installer is larger than the allowed download limit.')
  }

  const directory = join(app.getPath('temp'), 'jssandbox-updates')
  await mkdir(directory, { recursive: true })
  let downloadName = 'JsSandbox-Setup.exe'
  try {
    downloadName = decodeURIComponent(new URL(url).pathname.split('/').pop() || downloadName)
  } catch {
    // Keep the default name when the URL contains an invalid escape sequence.
  }
  const fileName = safeFileName(downloadName)
  const filePath = join(directory, fileName.endsWith('.exe') ? fileName : `${fileName}.exe`)

  let received = 0
  const source = Readable.fromWeb(
    response.body as unknown as import('node:stream/web').ReadableStream
  )
  source.on('data', (chunk: Buffer) => {
    received += chunk.length
    if (received > MAX_DOWNLOAD_BYTES) {
      source.destroy(new Error('The update installer is larger than the allowed download limit.'))
      return
    }
    onProgress({
      received,
      total: Number.isFinite(declaredSize) ? declaredSize : 0,
      percent: declaredSize > 0 ? Math.min(100, Math.round((received / declaredSize) * 100)) : 0
    })
  })

  await pipeline(source, createWriteStream(filePath)).catch(async (error) => {
    await unlink(filePath).catch(() => undefined)
    throw error
  })

  if (declaredSize > 0 && received !== declaredSize) {
    await unlink(filePath).catch(() => undefined)
    throw new Error('The update download was incomplete. Try again.')
  }

  const launchError = await shell.openPath(filePath)
  if (launchError) {
    throw new Error(launchError)
  }

  setTimeout(() => app.quit(), 1_800)
  return { filePath, launched: true }
}
