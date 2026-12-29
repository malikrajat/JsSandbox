import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => {
  errors.push(error.message)
  console.log('[pageerror]', error.message)
})

async function setCode(text) {
  await page.evaluate((value) => {
    const api = window.__jssandboxMonaco
    api.editor.getEditors()[0].getModel().setValue(value)
  }, text)
}

async function openSettings() {
  await page.locator('button[title="Settings"]').click()
  await page.waitForSelector('.modal-settings')
}

async function closeSettings() {
  await page.locator('.modal-settings .modal-head .icon-button').click()
  await page.waitForTimeout(250)
}

await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(2_500)

await openSettings()
await page.locator('.toggle-row', { hasText: 'Auto Run' }).locator('.toggle').click()
await page.locator('.settings-nav-item').filter({ hasText: 'Appearance' }).click()
await page.locator('.range-field input').evaluate((element) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(element, '18')
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
})
await page.locator('.settings-nav-item').filter({ hasText: 'Editor' }).click()
await page.locator('.settings-section select').selectOption('4')
await page.locator('.toggle-row', { hasText: 'Line Wrap' }).locator('.toggle').click()
await page.locator('.toggle-row', { hasText: 'Minimap' }).locator('.toggle').click()
await page.locator('.toggle-row', { hasText: 'Line Numbers' }).locator('.toggle').click()
await page.waitForTimeout(400)
await closeSettings()

const options = await page.evaluate(() => {
  const api = window.__jssandboxMonaco
  const editor = api.editor.getEditors()[0]
  const values = editor.getOptions()
  return {
    fontSize: values.get(api.editor.EditorOption.fontSize),
    minimap: values.get(api.editor.EditorOption.minimap),
    lineNumbers: values.get(api.editor.EditorOption.lineNumbers),
    wordWrap: values.get(api.editor.EditorOption.wordWrap),
    modelTabSize: editor.getModel()?.getOptions().tabSize,
    autoRunOff: localStorage.getItem('jssandbox:settings.v1')
  }
})
console.log('editor options:', options)

const before = await page.locator('.console-body').innerText()
await setCode("console.log('should not auto run')\n'no auto'")
await page.waitForTimeout(3_000)
const after = await page.locator('.console-body').innerText()
console.log('auto-run stayed off:', before === after)
console.log('console after edit:', after.replace(/\n/g, ' | '))

await page.locator('.run-button').click()
await page.waitForTimeout(2_500)
console.log(
  'after manual run:',
  (await page.locator('.console-body').innerText()).replace(/\n/g, ' | ')
)

await openSettings()
await page.locator('.settings-nav-item').filter({ hasText: 'General' }).click()
await page
  .locator('.toggle-row', { hasText: 'Clear output on every run' })
  .locator('.toggle')
  .click()
await closeSettings()
await setCode("console.log('second run')\n'second result'")
await page.locator('.run-button').click()
await page.waitForTimeout(2_500)
const combined = await page.locator('.console-body').innerText()
console.log('\nclear-on-run off:', combined.replace(/\n/g, ' | '))
console.log('contains first:', combined.includes('should not auto run'))
console.log('contains second:', combined.includes('second run'))

await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(1_500)
const persisted = await page.evaluate(() => {
  const api = window.__jssandboxMonaco
  const values = api.editor.getEditors()[0].getOptions()
  return {
    fontSize: values.get(api.editor.EditorOption.fontSize),
    autos: JSON.parse(localStorage.getItem('jssandbox:settings.v1') || '{}')
  }
})
console.log('\npersisted:', JSON.stringify(persisted))
console.log('errors:', errors)
await page.screenshot({ path: 'screenshots/v2-settings-custom.png' })
await app.close()
