import { _electron as electron } from 'playwright-core'

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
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
console.log('line text:', await page.locator('.view-lines .view-line').first().innerText())
console.log('inline:', await page.locator('.jssandbox-inline-error').allInnerTexts())
console.log('editor text:', await page.evaluate(() => window.__jssandboxMonaco.editor.getEditors()[0].getModel().getValue()))
await page.screenshot({ path: 'screenshots/error-lens-fixed.png' })
await page.screenshot({ path: 'docs/error-lens.png' })
await app.close()
