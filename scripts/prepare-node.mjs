import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmod, copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const binaries = join(root, 'src-tauri', 'binaries')
const cache = join(root, 'src-tauri', '.cache', 'node')
const version = process.versions.node
const isWindows = process.platform === 'win32'
const NODE_DIST_BASE = `https://nodejs.org/dist/v${version}`
let checksumsPromise = null

function hostTriple() {
  const platform = isWindows
    ? 'pc-windows-msvc'
    : process.platform === 'darwin'
      ? 'apple-darwin'
      : 'unknown-linux-gnu'
  return `${process.arch === 'x64' ? 'x86_64' : process.arch === 'arm64' ? 'aarch64' : process.arch}-${platform}`
}

function binaryName(triple) {
  return `node-${triple}${isWindows ? '.exe' : ''}`
}

function esbuildBinaryName(triple) {
  return `esbuild-${triple}${isWindows ? '.exe' : ''}`
}

function esbuildPackage(triple) {
  const platform = triple.includes('windows')
    ? 'win32'
    : triple.includes('apple-darwin')
      ? 'darwin'
      : 'linux'
  const arch = triple.startsWith('aarch64') ? 'arm64' : 'x64'
  return `@esbuild/${platform}-${arch}`
}

function esbuildPath(triple) {
  const directory = join(root, 'node_modules', ...esbuildPackage(triple).split('/'))
  return isWindows ? join(directory, 'esbuild.exe') : join(directory, 'bin', 'esbuild')
}

async function prepareEsbuild(requested) {
  if (requested === 'universal-apple-darwin') {
    const x64 = esbuildPath('x86_64-apple-darwin')
    const arm64 = esbuildPath('aarch64-apple-darwin')
    if (!(await exists(x64)) || !(await exists(arm64))) {
      const esbuildVersion = JSON.parse(
        await readFile(join(root, 'node_modules', 'esbuild', 'package.json'), 'utf8')
      ).version
      execFileSync(
        'npm',
        [
          'install',
          '--no-save',
          '--package-lock=false',
          '--force',
          '--ignore-scripts',
          '--no-audit',
          '--no-fund',
          `@esbuild/darwin-x64@${esbuildVersion}`,
          `@esbuild/darwin-arm64@${esbuildVersion}`
        ],
        { cwd: root, stdio: 'inherit' }
      )
    }
    const destination = join(binaries, esbuildBinaryName(requested))
    execFileSync('lipo', ['-create', x64, arm64, '-output', destination], { stdio: 'inherit' })
    await chmod(destination, 0o755)
    console.log(`[esbuild] ${destination}`)
    return
  }

  const source = esbuildPath(requested)
  if (!(await exists(source))) {
    throw new Error(
      `The esbuild binary for ${requested} is missing. Run "npm install" on this platform first.`
    )
  }
  const destination = join(binaries, esbuildBinaryName(requested))
  await copyBinary(source, destination)
}

function distSuffix(triple) {
  const arch = triple.startsWith('aarch64') ? 'arm64' : triple.startsWith('x86_64') ? 'x64' : null
  if (!arch) throw new Error(`Unsupported Node.js architecture: ${triple}`)
  if (triple.includes('windows')) return { platform: 'win', arch, ext: 'zip' }
  if (triple.includes('apple-darwin')) return { platform: 'darwin', arch, ext: 'tar.gz' }
  if (triple.includes('linux')) return { platform: 'linux', arch, ext: 'tar.gz' }
  throw new Error(`Unsupported Node.js target: ${triple}`)
}

async function exists(path) {
  return existsSync(path)
}

async function download(url, destination, timeoutMs = 120_000) {
  if (await exists(destination)) return destination
  console.log(`[node] downloading ${url}`)
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
  if (!response.ok) throw new Error(`Download failed with HTTP ${response.status}: ${url}`)
  const buffer = Buffer.from(await response.arrayBuffer())
  await mkdir(dirname(destination), { recursive: true })
  await writeFile(destination, buffer)
  return destination
}

async function nodeChecksums() {
  if (!checksumsPromise) {
    checksumsPromise = (async () => {
      const url = `${NODE_DIST_BASE}/SHASUMS256.txt`
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) })
      if (!response.ok) {
        throw new Error(`Could not download Node.js checksums (HTTP ${response.status}): ${url}`)
      }
      const entries = new Map()
      for (const line of (await response.text()).split(/\r?\n/)) {
        const match = line.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/)
        if (match) entries.set(match[2].trim(), match[1].toLowerCase())
      }
      if (entries.size === 0) throw new Error(`Node.js checksum file was empty: ${url}`)
      return entries
    })().catch((error) => {
      checksumsPromise = null
      throw error
    })
  }
  return checksumsPromise
}

async function sha256File(path) {
  return createHash('sha256')
    .update(await readFile(path))
    .digest('hex')
}

async function verifyNodeArchive(archivePath, archiveName) {
  const entries = await nodeChecksums()
  const expected = entries.get(archiveName)
  if (!expected) {
    throw new Error(`Node.js SHASUMS256.txt does not list ${archiveName}.`)
  }
  const actual = await sha256File(archivePath)
  if (actual !== expected) {
    throw new Error(`SHA-256 mismatch for ${archiveName}: expected ${expected}, got ${actual}.`)
  }
  console.log(`[node] verified SHA-256 for ${archiveName}`)
  return actual
}

function extract(archive, destination) {
  execFileSync('tar', ['-xf', archive, '-C', destination], { stdio: 'inherit' })
}

async function findBinary(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      const nested = await findBinary(path)
      if (nested) return nested
    } else if (entry.name === 'node.exe' || entry.name === 'node') {
      return path
    }
  }
  return null
}

async function downloadNode(triple) {
  const { platform, arch, ext } = distSuffix(triple)
  const folder = `node-v${version}-${platform}-${arch}`
  const archiveName = `${folder}.${ext}`
  const archive = join(cache, archiveName)
  const destination = join(cache, folder)
  await download(`${NODE_DIST_BASE}/${archiveName}`, archive)
  try {
    await verifyNodeArchive(archive, archiveName)
  } catch (error) {
    await rm(archive, { force: true })
    await rm(destination, { recursive: true, force: true })
    throw error
  }
  if (!(await exists(destination))) {
    await mkdir(destination, { recursive: true })
    extract(archive, destination)
  }
  const binary = await findBinary(destination)
  if (!binary) throw new Error(`Could not find the Node.js binary in ${destination}`)
  return binary
}

async function copyBinary(source, destination) {
  await mkdir(dirname(destination), { recursive: true })
  await copyFile(source, destination)
  if (!isWindows) await chmod(destination, 0o755)
  console.log(`[node] ${destination}`)
}

async function copyLicense(sourceDirectory) {
  const destination = join(root, 'src-tauri', 'resources', 'node', 'LICENSE')
  for (const directory of [sourceDirectory, dirname(sourceDirectory)]) {
    for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt']) {
      const source = join(directory, name)
      if (await exists(source)) {
        await mkdir(dirname(destination), { recursive: true })
        await copyFile(source, destination)
        console.log(`[node] ${destination}`)
        return
      }
    }
  }

  try {
    const sources = [
      `https://raw.githubusercontent.com/nodejs/node/v${version}/LICENSE`,
      `https://nodejs.org/dist/v${version}/LICENSE`
    ]
    for (const source of sources) {
      const response = await fetch(source, { signal: AbortSignal.timeout(10_000) })
      if (!response.ok) continue
      await mkdir(dirname(destination), { recursive: true })
      await writeFile(destination, Buffer.from(await response.arrayBuffer()))
      console.log(`[node] ${destination}`)
      return
    }
  } catch {
    // The bundle still runs without a license copy; release tooling should
    // include the Node.js license alongside the installer.
  }
}

async function main() {
  await mkdir(binaries, { recursive: true })
  await mkdir(join(root, 'src-tauri', 'resources', 'node'), { recursive: true })
  const requested = process.argv[2] || process.env.JSSANDBOX_NODE_TARGET || hostTriple()
  await prepareEsbuild(requested)

  if (requested === 'universal-apple-darwin') {
    const destination = join(binaries, binaryName(requested))
    if (await exists(destination)) {
      console.log(`[node] ${destination} already exists`)
      await copyLicense(dirname(process.execPath))
      return
    }
    const [x64, arm64] = await Promise.all([
      downloadNode('x86_64-apple-darwin'),
      downloadNode('aarch64-apple-darwin')
    ])
    execFileSync('lipo', ['-create', x64, arm64, '-output', destination], { stdio: 'inherit' })
    await chmod(destination, 0o755)
    console.log(`[node] ${destination}`)
    await copyLicense(dirname(x64))
    return
  }

  const destination = join(binaries, binaryName(requested))
  if (await exists(destination)) {
    console.log(`[node] ${destination} already exists`)
    await copyLicense(dirname(process.execPath))
    return
  }

  const host = hostTriple()
  if (requested === host && !process.env.JSSANDBOX_NODE_BINARY) {
    await copyBinary(process.execPath, destination)
    await copyLicense(dirname(process.execPath))
    return
  }

  if (process.env.JSSANDBOX_NODE_BINARY) {
    await copyBinary(process.env.JSSANDBOX_NODE_BINARY, destination)
    await copyLicense(dirname(process.env.JSSANDBOX_NODE_BINARY))
    return
  }

  const downloaded = await downloadNode(requested)
  await copyBinary(downloaded, destination)
  await copyLicense(dirname(downloaded))
}

export { distSuffix, sha256File, verifyNodeArchive }

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error('[node] preparation failed')
    console.error(error)
    process.exitCode = 1
  })
}
