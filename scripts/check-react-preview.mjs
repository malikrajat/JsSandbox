import { launchApp } from './tauri-harness.mjs'

const code = `import React from 'react'
import { createRoot } from 'react-dom/client'
console.log('react module loaded')
createRoot(document.getElementById('root')!).render(<h1 id="react">React in preview</h1>)
'react done'`

const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(1_500)

await page.selectOption('.language-select', 'tsx')
await page.selectOption('.runtime-select', 'browser')
await page.waitForTimeout(800)
await page.evaluate((value) => {
  const api = window.__jssandboxMonaco
  api.editor.getEditors()[0].getModel().setValue(value)
}, code)
await page.waitForTimeout(6_000)

console.log(await page.locator('.console-body').innerText())
const frame = page.frameLocator('.preview-frame')
console.log('h1 count:', await frame.locator('#react').count())
console.log(
  'h1 text:',
  await frame
    .locator('#react')
    .innerText()
    .catch(() => '(missing)')
)
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))
await page.screenshot({ path: 'screenshots/v2-react-preview.png' })
await app.close()
