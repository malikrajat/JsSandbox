import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })

await page.locator('.switch').click()
await page.waitForTimeout(200)
await page.selectOption('.language-select', 'tsx')
await page.evaluate(() => {
  const api = window.__jssandboxMonaco
  api.editor
    .getEditors()[0]
    .getModel()
    .setValue(
      "import React from 'react'\nconst element = <div>Hello from TSX</div>\n'TSX rendered: ' + element.type"
    )
})
await page.locator('.run-button').click()
await page.waitForTimeout(4_000)
console.log(await page.locator('.console-body').innerText())
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))
await page.screenshot({ path: 'screenshots/tsx.png' })
await app.close()
