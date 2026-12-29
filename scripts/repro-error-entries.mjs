import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(500)

const code = `console.log('Hello, World!')
console.log(3125)
await Promise.resolve('Top-level await')
console.log([2, 4, 6, 8])
console.log(undefined)
const a = 2
a = 3
`
await page.evaluate((value) => {
  window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
}, code)
await page.waitForTimeout(4_000)
console.log('state:', await page.locator('.state').innerText())
console.log('entries:', await page.locator('.entry').allInnerTexts())
console.log(
  'markers:',
  await page.evaluate(() =>
    window.__jssandboxMonaco.editor
      .getModelMarkers({})
      .map((m) => ({ message: m.message, line: m.startLineNumber }))
  )
)
console.log('errors:', errors)
await page.screenshot({ path: 'screenshots/repro-error-entries.png' })
await app.close()
