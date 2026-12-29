import { launchApp } from './tauri-harness.mjs'
import { join } from 'node:path'

const app = await launchApp({
  executablePath: join(process.cwd(), 'src-tauri', 'target', 'release', 'jssandbox.exe'),
  args: [],
  timeout: 60_000
})
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 30_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 30_000 })
await page.selectOption('.language-select', 'tsx')
await page.waitForTimeout(500)
const code = `import React from 'react'
React.useEffect(0)
const el = <div>Hello</div>
el
`
await page.evaluate((value) => {
  window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
}, code)
await page.waitForTimeout(4_000)
console.log(
  'types chip:',
  await page.locator('.types-chip').count(),
  await page.locator('.types-chip').allInnerTexts()
)
console.log(
  'types title:',
  await page
    .locator('.types-chip')
    .getAttribute('title')
    .catch(() => '')
)
const bundle = await page.evaluate(async (source) => {
  return window.jssandbox.loadTypes({
    cwd: localStorage.getItem('jssandbox:cwd') || '',
    code: source
  })
}, code)
console.log('bundle:', {
  packages: bundle.packages,
  files: bundle.files.length,
  missing: bundle.missing,
  truncated: bundle.truncated,
  sample: bundle.files.slice(0, 4).map((file) => file.path)
})
await app.close()
