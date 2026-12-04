import { _electron as electron } from 'playwright-core'
import { copyFile } from 'node:fs/promises'

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(1_000)
await page.keyboard.press('Control+i')
await page.waitForSelector('.modal-settings')
await page.waitForTimeout(800)
await page.screenshot({ path: 'docs/packages.png' })
await app.close()
await copyFile('screenshots/packaged-hybrid.png', 'docs/hybrid.png')
console.log('docs screenshots updated')
