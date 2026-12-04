import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

if (process.platform !== 'darwin') {
  console.error('The universal macOS build must be run on macOS.')
  process.exit(1)
}

const root = process.cwd()
const esbuildPackage = JSON.parse(
  readFileSync(join(root, 'node_modules', 'esbuild', 'package.json'), 'utf8')
)
const required = ['@esbuild/darwin-x64', '@esbuild/darwin-arm64']

function packagePaths(name) {
  const [scope, packageName] = name.split('/')
  const packageDir = join(root, 'node_modules', scope, packageName)
  return {
    packageJson: join(packageDir, 'package.json'),
    binary: join(packageDir, 'bin', 'esbuild')
  }
}

function isReady(name) {
  const paths = packagePaths(name)
  if (!existsSync(paths.packageJson) || !existsSync(paths.binary)) return false
  try {
    return JSON.parse(readFileSync(paths.packageJson, 'utf8')).version === esbuildPackage.version
  } catch {
    return false
  }
}

const missing = required.filter((name) => !isReady(name))

if (missing.length > 0) {
  console.log(`Installing ${missing.join(', ')} for the universal macOS build...`)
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
      ...missing.map((name) => `${name}@${esbuildPackage.version}`)
    ],
    { cwd: root, stdio: 'inherit' }
  )
}

const stillMissing = required.filter((name) => !isReady(name))
if (stillMissing.length > 0) {
  console.error(`Could not prepare ${stillMissing.join(', ')} for the universal macOS build.`)
  process.exit(1)
}

console.log('Both macOS esbuild binaries are ready for the universal build.')
