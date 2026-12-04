import { _electron as electron } from 'playwright-core'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const root = process.cwd()
const workspace = await mkdtemp(join(tmpdir(), 'jssandbox-packaged-types-'))
await writeFile(
  join(workspace, 'package.json'),
  JSON.stringify({ name: 'packaged-types-test', version: '1.0.0', private: true }, null, 2)
)
const install = spawnSync(
  process.platform === 'win32' ? 'npm.cmd' : 'npm',
  ['install', 'zod', '--no-audit', '--no-fund'],
  { cwd: workspace, encoding: 'utf8', shell: process.platform === 'win32' }
)
console.log('zod install:', install.status)

const code = `import { z } from 'zod'

const schema = z.object({ name: z.string() })
const value = schema.parse({ name: 'Ada' })
const broken: number = z.string()
broken
`

const app = await electron.launch({
  executablePath: join(root, 'release', 'win-unpacked', 'JsSandbox.exe'),
  args: [],
  timeout: 60_000,
  env: { ...process.env, JSSANDBOX_DEBUG: '1' }
})
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => {
  errors.push(error.message)
  console.log('[pageerror]', error.message)
})

await page.waitForSelector('.monaco-editor', { timeout: 30_000 })
await page.evaluate((dir) => {
  localStorage.clear()
  localStorage.setItem('jssandbox:cwd', dir)
}, workspace)
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 30_000 })
await page.selectOption('.language-select', 'typescript')
await page.waitForTimeout(500)
await page.evaluate((value) => {
  window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
}, code)
await page.waitForSelector('.types-chip', { timeout: 30_000 })
await page.waitForTimeout(3_000)

console.log('types chip:', await page.locator('.types-chip').innerText())
console.log('types title:', await page.locator('.types-chip').getAttribute('title'))

const analysis = await page.evaluate(async (source) => {
  const api = window.__jssandboxMonaco
  const editor = api.editor.getEditors()[0]
  const model = editor.getModel()
  const bundle = await window.jssandbox.loadTypes({
    cwd: localStorage.getItem('jssandbox:cwd') || '',
    code: source
  })
  const getWorker = await api.typescript.getTypeScriptWorker()
  const worker = await getWorker(model.uri)
  const offset = model.getValue().indexOf('schema.parse') + 'schema.'.length
  const completions = await worker.getCompletionsAtPosition(model.uri.toString(), offset)
  const markers = api.editor.getModelMarkers({ owner: 'typescript' }).map((marker) => ({
    code: marker.code,
    message: marker.message,
    line: marker.startLineNumber
  }))
  return {
    files: bundle.files.length,
    packages: bundle.packages,
    missing: bundle.missing,
    truncated: bundle.truncated,
    completions: completions?.entries.slice(0, 30).map((entry) => entry.name) ?? [],
    markers
  }
}, code)

console.log('bundle:', JSON.stringify({ ...analysis, completions: undefined, markers: undefined }))
console.log('completions:', analysis.completions)
console.log('markers:', analysis.markers)

const errorCode = "const age: number = 'old'\nage\n"
await page.evaluate((value) => {
  window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
}, errorCode)
await page.waitForTimeout(2_500)
console.log('\n--- packaged Error Lens ---')
console.log('line:', await page.locator('.view-lines .view-line').first().innerText())
console.log('inline:', await page.locator('.jssandbox-inline-error').allInnerTexts())
console.log('line highlights:', await page.locator('.jssandbox-diagnostic-line-error').count())
console.log('glyphs:', await page.locator('.jssandbox-glyph-error').count())
await page.screenshot({ path: 'screenshots/packaged-error-lens.png' })

console.log('errors:', errors)
await app.close()
await rm(workspace, { recursive: true, force: true })
