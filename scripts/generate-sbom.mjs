import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const outputDirectory = resolve(root, process.argv[2] || 'sbom')
const platformLabel = process.argv[3] || `${process.platform}-${process.arch}`
const isWindows = process.platform === 'win32'

function run(command, args, label) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024
  })
  if (result.error) {
    throw new Error(`${label} failed to start: ${result.error.message}`)
  }
  if (result.status !== 0) {
    const stderr = (result.stderr || '').trim()
    throw new Error(`${label} failed with exit code ${result.status}${stderr ? `: ${stderr}` : ''}`)
  }
  return result.stdout
}

function runNpm(args, label) {
  if (process.env.npm_execpath) {
    return run(process.execPath, [process.env.npm_execpath, ...args], label)
  }
  if (isWindows) {
    const command = ['npm', ...args].map((part) => `"${part.replace(/"/g, '\\"')}"`).join(' ')
    return run(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', command], label)
  }
  return run('npm', args, label)
}

function parseJson(text, label) {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`${label} did not produce valid JSON: ${error.message}`)
  }
}

mkdirSync(outputDirectory, { recursive: true })

const npmSbom = parseJson(
  runNpm(['sbom', '--sbom-format=cyclonedx', '--omit=optional', '--package-lock-only'], 'npm sbom'),
  'npm sbom'
)
const npmPath = resolve(outputDirectory, `npm-${platformLabel}.cdx.json`)
writeFileSync(npmPath, `${JSON.stringify(npmSbom, null, 2)}\n`, 'utf8')

const cargoMetadata = parseJson(
  run(
    'cargo',
    ['metadata', '--locked', '--format-version', '1', '--manifest-path', 'src-tauri/Cargo.toml'],
    'cargo metadata'
  ),
  'cargo metadata'
)
const cargoPath = resolve(outputDirectory, `rust-metadata-${platformLabel}.json`)
writeFileSync(cargoPath, `${JSON.stringify(cargoMetadata, null, 2)}\n`, 'utf8')

const versions = {
  node: process.version,
  npm: runNpm(['--version'], 'npm --version').trim(),
  cargo: run('cargo', ['--version'], 'cargo --version').trim(),
  rustc: run('rustc', ['--version'], 'rustc --version').trim()
}
const manifestPath = resolve(outputDirectory, `manifest-${platformLabel}.json`)
writeFileSync(
  manifestPath,
  `${JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      platform: platformLabel,
      versions,
      files: [npmPath, cargoPath].map((file) => file.slice(outputDirectory.length + 1))
    },
    null,
    2
  )}\n`,
  'utf8'
)

console.log(`[sbom] wrote ${npmPath}`)
console.log(`[sbom] wrote ${cargoPath}`)
console.log(`[sbom] wrote ${manifestPath}`)
