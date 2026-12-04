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
const missing = required.filter((name) => {
  const [scope, packageName] = name.split('/')
  return !existsSync(join(root, 'node_modules', scope, packageName, 'bin', 'esbuild'))
})

if (missing.length === 0) {
  console.log('Both macOS esbuild binaries are already installed.')
  process.exit(0)
}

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
console.log('Universal macOS esbuild binaries are ready.')
