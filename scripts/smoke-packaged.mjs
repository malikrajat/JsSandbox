import { _electron as electron } from 'playwright-core'
import { join } from 'node:path'

const root = process.cwd()
const executablePath = join(root, 'release', 'win-unpacked', 'JsSandbox.exe')

const app = await electron.launch({
  executablePath,
  args: [],
  timeout: 60_000,
  env: { ...process.env, JSSANDBOX_DEBUG: '1', JSSANDBOX_TIMEOUT_MS: '5000' }
})

const electronProcess = app.process()
electronProcess.stdout?.on('data', (chunk) => process.stdout.write(`[main] ${chunk}`))
electronProcess.stderr?.on('data', (chunk) => process.stdout.write(`[main:err] ${chunk}`))

const page = await app.firstWindow()
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') {
    console.log(`[renderer:${message.type()}] ${message.text()}`)
  }
})
page.on('pageerror', (error) => console.log(`[pageerror] ${error.stack ?? error.message}`))

await page.waitForLoadState('domcontentloaded')
await page.waitForSelector('.monaco-editor', { timeout: 30_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 30_000 })
await page.waitForTimeout(4_000)

console.log('--- packaged startup ---')
console.log(await page.locator('.console-body').innerText())
console.log('--- status ---')
console.log(await page.locator('.statusbar').innerText())
await page.screenshot({ path: join(root, 'screenshots', 'packaged.png') })

await page.locator('.switch').click()
await page.waitForTimeout(200)

await page.evaluate(() => {
  const api = window.__jssandboxMonaco
  api.editor.getEditors()[0].getModel().setValue("console.log('packaged runner works')\n6 * 7")
})
await page.locator('.run-button').click()
await page.waitForTimeout(3_000)

console.log('\n--- packaged manual run ---')
console.log(await page.locator('.console-body').innerText())
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))

await page.selectOption('.language-select', 'tsx')
await page.evaluate(() => {
  const api = window.__jssandboxMonaco
  api.editor.getEditors()[0].getModel().setValue(
    "import React from 'react'\nconst element = <div>Hello from packaged TSX</div>\n'TSX: ' + element.type"
  )
})
await page.locator('.run-button').click()
await page.waitForTimeout(4_000)
console.log('\n--- packaged JSX/TSX ---')
console.log(await page.locator('.console-body').innerText())
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))
await page.screenshot({ path: join(root, 'screenshots', 'packaged-tsx.png') })

const info = await page.evaluate(() => window.jssandbox.getAppInfo())
console.log('\napp info:', JSON.stringify(info, null, 2))

await app.close()
