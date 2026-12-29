import { launchApp } from './tauri-harness.mjs'
import { join } from 'node:path'

const app = await launchApp({
  executablePath: join(process.cwd(), 'src-tauri', 'target', 'release', 'jssandbox.exe'),
  args: [],
  timeout: 60_000,
  env: { ...process.env, JSSANDBOX_DEBUG: '1' }
})
const proc = app.process()
proc.stdout?.on('data', (chunk) => process.stdout.write(`[main] ${chunk}`))
proc.stderr?.on('data', (chunk) => process.stdout.write(`[main:err] ${chunk}`))
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 30_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 30_000 })
await page.waitForTimeout(1_000)
await page.selectOption('.runtime-select', 'hybrid')
await page.waitForTimeout(500)
await page.evaluate(() => {
  window.__jssandboxMonaco.editor
    .getEditors()[0]
    .getModel()
    .setValue(
      "console.log('hybrid packaged log')\ndocument.getElementById('root').innerHTML = '<h1 id=\"h\">Hi</h1>'\n'packaged hybrid result'"
    )
})
for (let i = 0; i < 8; i += 1) {
  await page.waitForTimeout(1_500)
  console.log(
    `t+${(i + 1) * 1.5}s`,
    (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '),
    '||',
    (await page.locator('.console-body').innerText()).replace(/\n/g, ' | ')
  )
}
console.log(
  'preview:',
  await page
    .frameLocator('.preview-frame')
    .locator('#h')
    .innerText()
    .catch(() => '(missing)')
)
await app.close()
