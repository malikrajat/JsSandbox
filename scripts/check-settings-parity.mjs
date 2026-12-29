import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => {
  errors.push(error.message)
  console.log('[pageerror]', error.message)
})

async function openSettings(section) {
  await page.keyboard.press('Control+,')
  await page.waitForSelector('.modal-settings')
  if (section) {
    await page.locator('.settings-nav-item').filter({ hasText: section }).click()
    await page.waitForTimeout(250)
  }
}

async function closeSettings() {
  await page.locator('.modal-settings .modal-head .icon-button').click()
  await page.waitForTimeout(300)
}

async function setCode(value) {
  await page.evaluate((text) => {
    window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(text)
  }, value)
}

await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(2_000)

await openSettings('Formatting')
await page.getByRole('switch', { name: 'Auto Format', exact: true }).click()
await page.getByRole('switch', { name: 'Single Quotes', exact: true }).click()
await closeSettings()
await setCode('const obj={a:1,b:"two"}\nobj')
await page.waitForTimeout(5_000)
console.log(
  'formatted:',
  await page.evaluate(() => window.__jssandboxMonaco.editor.getEditors()[0].getModel().getValue())
)
console.log(
  'format console:',
  (await page.locator('.console-body').innerText()).replace(/\n/g, ' | ')
)
await page.screenshot({ path: 'screenshots/parity-format.png' })

await openSettings('Editor')
await page.getByRole('switch', { name: 'Vim Keys', exact: true }).click()
await closeSettings()
await page.waitForTimeout(1_500)
console.log('vim status visible:', await page.locator('.vim-status:not(.is-hidden)').count())
console.log(
  'vim status:',
  await page
    .locator('.vim-status')
    .innerText()
    .catch(() => '')
)
await page.screenshot({ path: 'screenshots/parity-vim.png' })
await openSettings('Editor')
await page.getByRole('switch', { name: 'Vim Keys', exact: true }).click()
await closeSettings()

await openSettings('Appearance')
await page.locator('.theme-card', { hasText: 'Dracula' }).click()
await page.getByRole('switch', { name: 'Tab Bar', exact: true }).click()
await closeSettings()
await page.waitForTimeout(500)
console.log('theme:', await page.evaluate(() => document.documentElement.dataset.theme))
console.log('tab strip after hide:', await page.locator('.tab-strip').count())
await page.screenshot({ path: 'screenshots/parity-dracula.png' })

await openSettings('Appearance')
await page.getByRole('switch', { name: 'Tab Bar', exact: true }).click()
await page.getByRole('switch', { name: 'Activity Bar', exact: true }).click()
await closeSettings()
console.log('activity bar hidden:', await page.locator('.activity-bar').count())
await openSettings('Appearance')
await page.getByRole('switch', { name: 'Activity Bar', exact: true }).click()
await page.getByRole('switch', { name: 'Status Bar', exact: true }).click()
await closeSettings()
console.log('status bar hidden:', await page.locator('.statusbar').count())
await openSettings('Appearance')
await page.getByRole('switch', { name: 'Status Bar', exact: true }).click()
await closeSettings()

await openSettings('General')
await page
  .locator('.field', { hasText: 'Default Runtime Environment' })
  .locator('select')
  .selectOption('hybrid')
await page
  .locator('.field', { hasText: 'Default Language' })
  .locator('select')
  .selectOption('typescript')
await closeSettings()
await page.keyboard.press('Control+T')
await page.waitForTimeout(1_000)
console.log('new tab runtime:', await page.locator('.runtime-select').inputValue())
console.log('new tab language:', await page.locator('.language-status-select').inputValue())
console.log('new tab count:', await page.locator('.tab').count())

await openSettings('Advanced')
await page.getByRole('switch', { name: 'Show Undefined', exact: true }).click()
await closeSettings()
await setCode('undefined')
await page.locator('.run-button').click()
await page.waitForTimeout(3_000)
console.log(
  '\nshow undefined:',
  (await page.locator('.console-body').innerText()).replace(/\n/g, ' | ')
)

await openSettings('General')
await page.getByRole('switch', { name: 'Auto Log', exact: true }).click()
await closeSettings()
await setCode('42')
await page.locator('.run-button').click()
await page.waitForTimeout(3_000)
console.log(
  'auto log off:',
  (await page.locator('.console-body').innerText()).replace(/\n/g, ' | ')
)
console.log('result entries:', await page.locator('.entry-result').count())
await openSettings('General')
await page.getByRole('switch', { name: 'Auto Log', exact: true }).click()
await closeSettings()

await openSettings('Advanced')
await page.getByRole('button', { name: 'Check for updates' }).click()
await page.waitForTimeout(1_500)
console.log('update message:', await page.locator('.update-message').innerText())
await page.screenshot({ path: 'screenshots/parity-advanced.png' })
await closeSettings()

await openSettings('NPM')
await page.waitForTimeout(800)
console.log('\nnpmrc:', (await page.locator('.npmrc-editor').inputValue()).replace(/\n/g, ' | '))
console.log('npm packages panel:', await page.locator('.npmrc-card').count())
await page.screenshot({ path: 'screenshots/parity-npm.png' })
await closeSettings()

console.log('\nerrors:', errors)
await app.close()
