import { rm } from 'node:fs/promises'
import { join } from 'node:path'

const root = process.cwd()
const target = join(root, 'src-tauri', 'target')
const profiles = process.env.TAURI_ENV_DEBUG === 'true' ? ['debug'] : ['release']

for (const profile of profiles) {
  for (const name of [
    'engine',
    'types',
    'icon.png',
    'NODE-LICENSE',
    'node.exe',
    'node',
    'esbuild.exe',
    'esbuild'
  ]) {
    await rm(join(target, profile, name), { recursive: true, force: true })
  }
}
console.log('[bundle] stale Tauri resources removed')
