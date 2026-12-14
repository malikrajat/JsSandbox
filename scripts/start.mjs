import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const executable = join(
  root,
  'src-tauri',
  'target',
  'release',
  process.platform === 'win32' ? 'jssandbox.exe' : 'jssandbox'
)

if (!existsSync(executable)) {
  console.error('The production build is missing. Run "npm run build" first.')
  process.exit(1)
}

const child = spawn(executable, [], {
  cwd: root,
  stdio: 'inherit',
  windowsHide: false
})
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  else process.exit(code ?? 0)
})
child.on('error', (error) => {
  console.error(error.message)
  process.exit(1)
})
