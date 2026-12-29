import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const scriptsDirectory = join(root, 'scripts')
const allChecks = readdirSync(scriptsDirectory)
  .filter((name) => name.startsWith('check-') && name.endsWith('.mjs'))
  .sort()

const unitChecks = new Set(['check-compiler-instrumentation.mjs', 'check-versions.mjs'])
const isPackaged = (name) => name.startsWith('check-packaged-')
const isUnit = (name) => unitChecks.has(name)
const labelFor = (name) => name.replace(/^check-/, '').replace(/\.mjs$/, '')
const defaultSuite = allChecks.filter((name) => !isPackaged(name))
const packagedSuite = allChecks.filter(isPackaged)

function printUsage() {
  console.log(`Usage: npm run check -- <names...>
       npm run check:all
       npm run check:packaged
       npm run check:list

Names may omit the "check-" prefix and ".mjs" suffix, for example:
  npm run check -- browser update-manual
  npm run check -- check-github-updates

Flags:
  --all               run every non-packaged check (default debug/release suite)
  --include-packaged  with --all, also run check-packaged-* scripts
  --packaged          run the check-packaged-* scripts (requires a release build)
  --list, --help      show this help and the available checks

E2E checks launch the built app through the WebView2 debugging protocol and
are Windows-only. Run "npm run build:debug" first (and "npm run build" for
packaged checks).`)
}

function printList() {
  printUsage()
  console.log('\nAvailable checks:')
  for (const name of allChecks) {
    const kind = isPackaged(name)
      ? 'packaged release exe'
      : isUnit(name)
        ? 'unit'
        : 'app exe (debug or release)'
    console.log(`  ${labelFor(name).padEnd(30)} ${kind}`)
  }
}

function resolveCheck(token) {
  const normalized = token
    .trim()
    .replace(/^check-/, '')
    .replace(/\.mjs$/, '')
  const candidate = `check-${normalized}.mjs`
  if (!allChecks.includes(candidate)) {
    console.error(`Unknown check: ${token}`)
    console.error('Run "npm run check:list" to see the available checks.')
    process.exit(1)
  }
  return candidate
}

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h') || args.includes('--list')) {
  if (args.includes('--list')) {
    printList()
  } else {
    printUsage()
  }
  process.exit(0)
}

const selected = []
const add = (name) => {
  if (!selected.includes(name)) selected.push(name)
}
let includePackaged = false

for (const arg of args) {
  if (arg === '--include-packaged') {
    includePackaged = true
  }
}

for (const arg of args) {
  if (arg === '--all') {
    for (const name of defaultSuite) add(name)
    if (includePackaged) {
      for (const name of packagedSuite) add(name)
    }
    continue
  }
  if (arg === '--packaged') {
    for (const name of packagedSuite) add(name)
    continue
  }
  if (arg === '--include-packaged' || arg.startsWith('-')) continue
  for (const part of arg.split(',')) {
    if (part.trim()) add(resolveCheck(part))
  }
}

if (selected.length === 0) {
  printUsage()
  process.exit(1)
}

const needsApp = selected.some((name) => !isUnit(name))
const needsRelease = selected.some(isPackaged)
const debugExecutable = join(root, 'src-tauri', 'target', 'debug', 'jssandbox.exe')
const releaseExecutable = join(root, 'src-tauri', 'target', 'release', 'jssandbox.exe')
const hasExecutableOverride = Boolean(process.env.JSSANDBOX_EXE)

if (needsRelease && !existsSync(releaseExecutable) && !hasExecutableOverride) {
  console.error('Packaged checks need a release build at src-tauri/target/release/jssandbox.exe.')
  console.error('Run "npm run build" first.')
  process.exit(1)
}
if (
  needsApp &&
  !existsSync(debugExecutable) &&
  !existsSync(releaseExecutable) &&
  !hasExecutableOverride
) {
  console.error('E2E checks need a built app executable. Run "npm run build:debug" first.')
  process.exit(1)
}

console.log(`Running ${selected.length} check(s): ${selected.map(labelFor).join(', ')}\n`)
const failures = []
for (const name of selected) {
  console.log(`\n=== ${name} ===`)
  const result = spawnSync(process.execPath, [join(scriptsDirectory, name)], {
    cwd: root,
    stdio: 'inherit',
    env: process.env
  })
  if (result.error) {
    console.error(result.error)
    failures.push(name)
  } else if (result.status !== 0) {
    console.error(`${name} exited with code ${result.status ?? 'unknown'}`)
    failures.push(name)
  }
}

if (failures.length > 0) {
  console.error(`\nFailed ${failures.length}/${selected.length} check(s):`)
  for (const name of failures) console.error(`  - ${name}`)
  process.exit(1)
}

console.log(`\nAll ${selected.length} check(s) passed.`)
