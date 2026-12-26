import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

const testsDirectory = join(process.cwd(), 'tests')
const files = readdirSync(testsDirectory)
  .filter((name) => name.endsWith('.test.mjs'))
  .sort()
  .map((name) => join(testsDirectory, name))

if (files.length === 0) {
  console.error('No *.test.mjs files found in tests/.')
  process.exit(1)
}

const result = spawnSync(process.execPath, ['--test', ...process.argv.slice(2), ...files], {
  stdio: 'inherit'
})
if (result.error) {
  console.error(result.error)
  process.exit(1)
}
process.exit(result.status ?? 1)
