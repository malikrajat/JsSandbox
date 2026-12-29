import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
page.on('pageerror', (error) => console.log('[pageerror]', error.message))
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(1_000)
await page.evaluate(() => {
  window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue('const x = 1\nx\n')
})
await page.locator('.monaco-editor').click()
await page.keyboard.press('Control+End')
await page.keyboard.type('const undoMe = 99')
await page.waitForTimeout(800)
console.log(
  'before undo:',
  await page.evaluate(() => window.__jssandboxMonaco.editor.getEditors()[0].getModel().getValue())
)
await page.locator('button[title="Main menu"]').click()
await page.locator('.menu-root-row', { hasText: 'Edit' }).hover()
await page.locator('.menu-row').filter({ hasText: /^Undo/ }).click()
await page.waitForTimeout(800)
console.log(
  'after undo:',
  await page.evaluate(() => window.__jssandboxMonaco.editor.getEditors()[0].getModel().getValue())
)
await app.close()
