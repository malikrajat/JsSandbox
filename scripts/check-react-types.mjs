import { launchApp } from './tauri-harness.mjs'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const workspace = await mkdtemp(join(tmpdir(), 'jssandbox-react-types-'))
const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate((dir) => {
  localStorage.clear()
  localStorage.setItem('jssandbox:cwd', dir)
}, workspace)
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.selectOption('.language-select', 'tsx')
await page.waitForTimeout(500)
const code = `import React from 'react'
React.useEffect(0)
const element = <div>Hello</div>
element
`
await page.evaluate((value) => {
  window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
}, code)
await page.waitForTimeout(3_500)
console.log(
  'types chip:',
  await page.locator('.types-chip').count(),
  await page.locator('.types-chip').allInnerTexts()
)
console.log(
  'markers:',
  await page.evaluate(() =>
    window.__jssandboxMonaco.editor.getModelMarkers({ owner: 'typescript' }).map((marker) => ({
      code: marker.code,
      message: marker.message,
      line: marker.startLineNumber
    }))
  )
)
console.log(
  'inline:',
  await page.locator('.jssandbox-inline-error, .jssandbox-inline-warning').allInnerTexts()
)
await page.screenshot({ path: 'screenshots/react-types.png' })
await app.close()
await rm(workspace, { recursive: true, force: true })
