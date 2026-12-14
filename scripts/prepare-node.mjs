import { execFileSync } from 'node:child_process'
import { chmod, copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const binaries = join(root, 'src-tauri', 'binaries')
const cache = join(root, 'src-tauri', '.cache', 'node')
const version = process.versions.node
const isWindows = process.platform === 'win32'

function hostTriple() {
  const platform = isWindows ? 'pc-windows-msvc' : process.platform === 'darwin' ? 'apple-darwin' : 'unknown-linux-gnu'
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
  if (triple.includes('windows')) return { platform: 'win', arch: triple.startsWith('aarch64') ? 'arm64' : 'x64', ext: 'zip' }
  if (triple.includes('apple-darwin')) return { platform: 'darwin', arch: triple.startsWith('aarch64') ? 'arm64' : 'x64', ext: 'tar.gz' }
  if (triple.includes('linux')) return { platform: 'linux', arch: triple.startsWith('aarch64') ? 'arm64' : 'x64', ext: 'tar.gz' }
  throw new Error(`Unsupported Node.js target: ${triple}`)
}

async function exists(path) {
  return existsSync(path)
}

async function download(url, destination) {
  if (await exists(destination)) return destination
  console.log(`[node] downloading ${url}`)
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Download failed with HTTP ${response.status}: ${url}`)
  const buffer = Buffer.from(await response.arrayBuffer())
  await mkdir(dirname(destination), { recursive: true })
  await writeFile(destination, buffer)
  return destination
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
  const archive = join(cache, `${folder}.${ext}`)
  await download(`https://nodejs.org/dist/v${version}/${folder}.${ext}`, archive)
  const destination = join(cache, folder)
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

main().catch(async (error) => {
  console.error('[node] preparation failed')
  console.error(error)
  process.exitCode = 1
})
