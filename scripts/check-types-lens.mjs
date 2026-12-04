import { _electron as electron } from 'playwright-core'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const workspace = await mkdtemp(join(tmpdir(), 'jssandbox-types-test-'))
await writeFile(
  join(workspace, 'package.json'),
  JSON.stringify({ name: 'types-test', version: '1.0.0', private: true }, null, 2)
)
const install = spawnSync(
  process.platform === 'win32' ? 'npm.cmd' : 'npm',
  ['install', 'zod', '--no-audit', '--no-fund'],
  { cwd: workspace, encoding: 'utf8', shell: process.platform === 'win32' }
)
console.log('zod install:', install.status, install.stdout?.slice(-200), install.stderr?.slice(-200))

const code = `import { z } from 'zod'

const schema = z.object({ name: z.string() })
const value = schema.parse({ name: 'Ada' })
const broken: number = z.string()
broken
`

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => {
  errors.push(error.message)
  console.log('[pageerror]', error.message)
})

await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate((dir) => {
  localStorage.clear()
  localStorage.setItem('jssandbox:cwd', dir)
}, workspace)
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.selectOption('.language-select', 'typescript')
await page.waitForTimeout(500)
await page.evaluate((value) => {
  window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
}, code)

await page.waitForSelector('.types-chip', { timeout: 20_000 })
await page.waitForTimeout(2_500)
console.log('\n--- types chip ---')
console.log(await page.locator('.types-chip').innerText())
console.log('title:', await page.locator('.types-chip').getAttribute('title'))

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
  const uri = model.uri.toString()
  const offset = model.getValue().indexOf('schema.parse') + 'schema.'.length
  const completions = await worker.getCompletionsAtPosition(uri, offset)
  const markers = api.editor.getModelMarkers({ owner: 'typescript' }).map((marker) => ({
    code: marker.code,
    message: marker.message,
    line: marker.startLineNumber
  }))
  return {
    bundle: {
      packages: bundle.packages,
      missing: bundle.missing,
      files: bundle.files.length,
      truncated: bundle.truncated,
      samplePaths: bundle.files.slice(0, 5).map((file) => file.path)
    },
    completionNames: completions?.entries.slice(0, 25).map((entry) => entry.name) ?? [],
    markers
  }
}, code)

console.log('\n--- type bundle ---')
console.log(JSON.stringify(analysis.bundle, null, 2))
console.log('completion names:', analysis.completionNames)
console.log('markers:', JSON.stringify(analysis.markers, null, 2))

const errorCode = "const age: number = 'old'\nage\n"
await page.evaluate((value) => {
  window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
}, errorCode)
await page.waitForTimeout(2_500)
console.log('\n--- Error Lens ---')
console.log('inline errors:', await page.locator('.jssandbox-inline-error').allInnerTexts())
console.log('line highlights:', await page.locator('.jssandbox-diagnostic-line-error').count())
console.log('glyphs:', await page.locator('.jssandbox-glyph-error').count())
const lensMarkers = await page.evaluate(() =>
  window.__jssandboxMonaco.editor
    .getModelMarkers({ owner: 'typescript' })
    .map((marker) => ({ code: marker.code, message: marker.message }))
)
console.log('markers:', lensMarkers)
await page.screenshot({ path: 'screenshots/error-lens.png' })

const fixedCode = 'const age: number = 42\nage\n'
await page.evaluate((value) => {
  window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
}, fixedCode)
await page.waitForTimeout(2_500)
console.log('\n--- after fix ---')
console.log('inline errors:', await page.locator('.jssandbox-inline-error').count())
console.log('line highlights:', await page.locator('.jssandbox-diagnostic-line-error').count())

console.log('page errors:', errors)
await app.close()
await rm(workspace, { recursive: true, force: true })
