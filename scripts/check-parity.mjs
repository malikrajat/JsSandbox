import { launchApp } from './tauri-harness.mjs'
import { mkdir } from 'node:fs/promises'

await mkdir('screenshots', { recursive: true })
const app = await launchApp({
  args: ['.'],
  cwd: process.cwd(),
  timeout: 30_000,
  env: { ...process.env, JSSANDBOX_DEBUG: '1' }
})
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => {
  errors.push(error.stack ?? error.message)
  console.log('[pageerror]', error.message)
})
page.on('console', (message) => {
  if (message.type() === 'error') console.log('[renderer:error]', message.text())
})

await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(2_000)

console.log('runtime options:', await page.locator('.runtime-select option').allInnerTexts())
console.log(
  'language options:',
  await page.locator('.language-status-select option').allInnerTexts()
)
console.log('activity buttons:', await page.locator('.activity-button').count())
console.log('tab strip:', await page.locator('.tab-strip').count())
console.log('status bar:', await page.locator('.statusbar').count())

await page.locator('button[title="Main menu"]').click()
await page.waitForTimeout(300)
console.log('menu groups:', await page.locator('.menu-root-row > span:first-child').allInnerTexts())
await page.screenshot({ path: 'screenshots/parity-menu.png' })
await page.locator('.menu-scrim').click({ position: { x: 900, y: 500 } })

await page.locator('.activity-button[title="Settings"]').click()
await page.waitForSelector('.modal-settings')
console.log('settings tabs:', await page.locator('.settings-nav-item strong').allInnerTexts())
await page.screenshot({ path: 'screenshots/parity-settings-general.png' })
await page.locator('.settings-nav-item').filter({ hasText: 'Editor' }).click()
await page.waitForTimeout(300)
await page.screenshot({ path: 'screenshots/parity-settings-editor.png' })
await page.locator('.settings-nav-item').filter({ hasText: 'Formatting' }).click()
await page.waitForTimeout(300)
await page.screenshot({ path: 'screenshots/parity-settings-formatting.png' })
await page.locator('.settings-nav-item').filter({ hasText: 'Appearance' }).click()
await page.waitForTimeout(300)
await page.screenshot({ path: 'screenshots/parity-settings-appearance.png' })
await page.locator('.settings-nav-item').filter({ hasText: 'Advanced' }).click()
await page.waitForTimeout(300)
await page.screenshot({ path: 'screenshots/parity-settings-advanced.png' })
await page.locator('.modal-settings .modal-head .icon-button').click()
await page.waitForTimeout(300)

await page.selectOption('.runtime-select', 'hybrid')
await page.waitForTimeout(700)
const hybridCode = `import fs from 'node:fs'
const root = document.getElementById('root')
root.innerHTML = '<h1 id="hybrid">Hybrid works</h1><p id="node-version">' + process.version + '</p>'
console.log('fs available:', typeof fs.readFileSync)
console.log('document available:', typeof document)
'hybrid done'
`
await page.evaluate((value) => {
  window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
}, hybridCode)
await page.waitForTimeout(5_000)
console.log('\n--- hybrid ---')
console.log((await page.locator('.console-body').innerText()).replace(/\n/g, ' | '))
console.log(
  'preview h1:',
  await page
    .frameLocator('.preview-frame')
    .locator('#hybrid')
    .innerText()
    .catch(() => '(missing)')
)
console.log(
  'preview node:',
  await page
    .frameLocator('.preview-frame')
    .locator('#node-version')
    .innerText()
    .catch(() => '(missing)')
)
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))
await page.screenshot({ path: 'screenshots/parity-hybrid.png' })

console.log('errors:', errors.length)
await app.close()
