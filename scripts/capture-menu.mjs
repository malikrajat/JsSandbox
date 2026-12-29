import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(500)
await page.locator('button[title="Main menu"]').click()
await page.waitForSelector('.menu-shell')
await page.waitForTimeout(400)
console.log('menu box:', await page.locator('.menu-shell').boundingBox())
console.log(
  'menu scroll:',
  await page
    .locator('.menu-flyout')
    .evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }))
)
await page.screenshot({ path: 'screenshots/menu-before.png' })
await page.keyboard.press('Escape')
await page.waitForTimeout(250)
console.log('menu after escape:', await page.locator('.menu-shell').count())
await app.close()
