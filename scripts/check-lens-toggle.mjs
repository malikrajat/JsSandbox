import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.selectOption('.language-select', 'typescript')
await page.waitForTimeout(400)
await page.evaluate(() => {
  window.__jssandboxMonaco.editor
    .getEditors()[0]
    .getModel()
    .setValue("const age: number = 'old'\nage\n")
})
await page.waitForTimeout(2_500)

console.log('inline count:', await page.locator('.jssandbox-inline-error').count())
console.log('line:', await page.locator('.view-lines .view-line').first().innerText())
console.log('highlight:', await page.locator('.jssandbox-diagnostic-line-error').count())
console.log('glyph:', await page.locator('.jssandbox-glyph-error').count())

await page.locator('.jssandbox-inline-error').first().hover()
await page.waitForTimeout(700)
const hovers = await page.locator('.monaco-hover').allInnerTexts()
console.log(
  'hover:',
  hovers.map((text) => text.replace(/\n/g, ' | '))
)
await page.keyboard.press('Escape')

await page.locator('button[title="Settings"]').click()
await page.waitForSelector('.modal-settings')
await page.locator('.settings-nav-item').filter({ hasText: 'Editor' }).click()
await page.locator('.toggle-row', { hasText: 'Linting' }).locator('.toggle').click()
await page.waitForTimeout(500)
await page.locator('.modal-settings .modal-head .icon-button').click()
await page.waitForTimeout(600)
console.log('\n--- disabled ---')
console.log('inline:', await page.locator('.jssandbox-inline-error').count())
console.log('highlight:', await page.locator('.jssandbox-diagnostic-line-error').count())
console.log('glyph:', await page.locator('.jssandbox-glyph-error').count())

await page.locator('button[title="Settings"]').click()
await page.waitForSelector('.modal-settings')
await page.locator('.settings-nav-item').filter({ hasText: 'Editor' }).click()
await page.locator('.toggle-row', { hasText: 'Linting' }).locator('.toggle').click()
await page.waitForTimeout(500)
await page.locator('.modal-settings .modal-head .icon-button').click()
await page.waitForTimeout(700)
console.log('\n--- enabled again ---')
console.log('inline:', await page.locator('.jssandbox-inline-error').count())
console.log('highlight:', await page.locator('.jssandbox-diagnostic-line-error').count())
console.log('glyph:', await page.locator('.jssandbox-glyph-error').count())
await page.screenshot({ path: 'screenshots/error-lens-toggle.png' })

await app.close()
