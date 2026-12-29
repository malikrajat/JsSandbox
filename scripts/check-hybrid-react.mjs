import { launchApp } from './tauri-harness.mjs'

const code = `import React from 'react'
import { createRoot } from 'react-dom/client'
createRoot(document.getElementById('root')!).render(<h1 id="react-hybrid">Hybrid React</h1>)
console.log('react hybrid loaded')
'hybrid react done'`

const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
page.on('pageerror', (error) => console.log('[pageerror]', error.message))
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(1_000)
await page.selectOption('.language-select', 'tsx')
await page.selectOption('.runtime-select', 'hybrid')
await page.waitForTimeout(500)
await page.evaluate((value) => {
  window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
}, code)
await page.waitForTimeout(5_000)
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))
console.log('console:', (await page.locator('.console-body').innerText()).replace(/\n/g, ' | '))
console.log(
  'hybrid react:',
  await page
    .frameLocator('.preview-frame')
    .locator('#react-hybrid')
    .innerText()
    .catch(() => '(missing)')
)
await page.screenshot({ path: 'screenshots/hybrid-react.png' })
await app.close()
