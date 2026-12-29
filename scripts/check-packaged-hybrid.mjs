import { launchApp } from './tauri-harness.mjs'
import { join } from 'node:path'

const root = process.cwd()
const app = await launchApp({
  executablePath: join(root, 'src-tauri', 'target', 'release', 'jssandbox.exe'),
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
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 30_000 })
await page.waitForTimeout(1_500)
console.log('cwd:', await page.locator('.status-cwd').innerText())
console.log('activity buttons:', await page.locator('.activity-button').count())
console.log('settings tabs count check:', await page.locator('.tab-strip').count())

await page.selectOption('.runtime-select', 'hybrid')
await page.waitForTimeout(600)
const code = `import fs from 'node:fs'
document.getElementById('root').innerHTML = '<h1 id="packaged-hybrid">Packaged hybrid</h1><p id="version">' + process.version + '</p>'
console.log('node fs:', typeof fs.readFileSync)
console.log('dom:', typeof document)
'hybrid packaged done'
`
await page.evaluate((value) => {
  window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
}, code)
await page.waitForTimeout(6_000)
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))
console.log('console:', (await page.locator('.console-body').innerText()).replace(/\n/g, ' | '))
console.log(
  'hybrid preview:',
  await page
    .frameLocator('.preview-frame')
    .locator('#packaged-hybrid')
    .innerText()
    .catch(() => '(missing)')
)
console.log(
  'hybrid version:',
  await page
    .frameLocator('.preview-frame')
    .locator('#version')
    .innerText()
    .catch(() => '(missing)')
)
await page.screenshot({ path: 'screenshots/packaged-hybrid.png' })

await page.keyboard.press('Control+,')
await page.waitForSelector('.modal-settings')
console.log('settings tabs:', await page.locator('.settings-nav-item strong').allInnerTexts())
await page.locator('.settings-nav-item').filter({ hasText: 'Formatting' }).click()
await page.waitForTimeout(400)
await page.getByRole('switch', { name: 'Auto Format', exact: true }).click()
await page.locator('.settings-nav-item').filter({ hasText: 'Appearance' }).click()
await page.waitForTimeout(300)
await page.screenshot({ path: 'screenshots/packaged-appearance.png' })
await page.locator('.modal-settings .modal-head .icon-button').click()
await page.waitForTimeout(300)
await page.evaluate(() => {
  window.__jssandboxMonaco.editor
    .getEditors()[0]
    .getModel()
    .setValue('const obj={a:1,b:"two"}\nobj')
})
await page.locator('.run-button').click()
await page.waitForTimeout(3_500)
console.log(
  'formatted packaged:',
  await page.evaluate(() => window.__jssandboxMonaco.editor.getEditors()[0].getModel().getValue())
)

console.log('errors:', errors)
await app.close()
