import { execFileSync } from 'node:child_process'
import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({
  args: ['.'],
  cwd: process.cwd(),
  timeout: 30_000,
  env: { ...process.env, JSSANDBOX_TIMEOUT_MS: '2500' }
})
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => {
  errors.push(error.message)
  console.log('[pageerror]', error.message)
})

async function setCode(value) {
  await page.evaluate((text) => {
    window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(text)
  }, value)
}

async function closeSettings() {
  await page.locator('.modal-settings .modal-head .icon-button').click()
  await page.waitForTimeout(250)
}

await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(1_000)
console.log('default cwd:', await page.locator('.status-cwd').innerText())

await page.locator('.activity-button[title="NPM Packages (Ctrl+I)"]').click()
await page.waitForSelector('.modal-settings')
console.log(
  'activity npm tab:',
  await page.locator('.settings-nav-item.is-active strong').innerText()
)
await closeSettings()

await page.keyboard.press('Control+i')
await page.waitForSelector('.modal-settings')
console.log('ctrl+i tab:', await page.locator('.settings-nav-item.is-active strong').innerText())
await closeSettings()

await page.locator('button[title="Main menu"]').click()
await page.locator('.menu-root-row', { hasText: 'Themes' }).hover()
await page
  .locator('.menu-theme-row')
  .filter({ has: page.locator('.menu-row-label', { hasText: /^Dracula$/ }) })
  .click()
await page.waitForTimeout(300)
console.log('menu theme:', await page.evaluate(() => document.documentElement.dataset.theme))

await page.keyboard.press('Control+,')
await page.waitForSelector('.modal-settings')
await page.locator('.settings-nav-item').filter({ hasText: 'General' }).click()
await page.getByRole('switch', { name: 'Confirm Close', exact: true }).click()
await closeSettings()

await page.keyboard.press('Control+T')
await page.waitForTimeout(500)
await setCode('const keep = 1')
await page.waitForTimeout(700)
let dialogs = 0
page.on('dialog', async (dialog) => {
  dialogs += 1
  await dialog.dismiss()
})
await page.locator('.tab.is-active').hover()
await page.locator('.tab.is-active .tab-close').click({ force: true })
await page.waitForTimeout(500)
if (process.platform === 'win32') {
  try {
    execFileSync('powershell', [
      '-NoProfile',
      '-Command',
      "$w=New-Object -ComObject WScript.Shell; $w.AppActivate('JsSandbox'); Start-Sleep -Milliseconds 400; $w.SendKeys('{ENTER}')"
    ])
    dialogs += 1
  } catch {
    // The native dialog may already be gone.
  }
}
await page.waitForTimeout(500)
console.log('confirm dismiss dialogs:', dialogs, 'tabs:', await page.locator('.tab').count())

await page.evaluate(() => {
  const raw = localStorage.getItem('jssandbox:settings.v1')
  const settings = raw ? JSON.parse(raw) : {}
  settings.loopProtection = false
  localStorage.setItem('jssandbox:settings.v1', JSON.stringify(settings))
})
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(800)
const activeTab = await page.locator('.tab.is-active').count()
console.log('active tabs after reload:', activeTab)
await setCode('while (true) {}')
await page.locator('.run-button').click()
await page.waitForTimeout(4_000)
console.log(
  'loop protection off status:',
  (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | ')
)
console.log('stop visible:', await page.locator('.stop-button').count())
await page.locator('.stop-button').click()
await page.waitForTimeout(800)

console.log('errors:', errors)
await app.close()
