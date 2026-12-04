import { _electron as electron } from 'playwright-core'

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(500)
await page.locator('button[title="Main menu"]').hover()
await page.waitForTimeout(250)
console.log(
  'icon hover:',
  await page.evaluate(() => {
    const style = getComputedStyle(document.querySelector('button[title="Main menu"]'))
    return { color: style.color, background: style.backgroundColor, border: style.borderColor }
  })
)
await page.locator('.brand-home').hover()
await page.waitForTimeout(250)
console.log(
  'brand hover:',
  await page.evaluate(() => {
    const style = getComputedStyle(document.querySelector('.brand-home'))
    return { background: style.backgroundColor, border: style.borderColor }
  })
)
await page.locator('.activity-button[title="Snippets"]').hover()
await page.waitForTimeout(250)
console.log(
  'activity hover:',
  await page.evaluate(() => {
    const style = getComputedStyle(document.querySelector('.activity-button[title="Snippets"]'))
    return { color: style.color, background: style.backgroundColor }
  })
)
await page.screenshot({ path: 'screenshots/hover-accent.png' })
await app.close()
