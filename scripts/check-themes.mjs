import { _electron as electron } from 'playwright-core'

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(2_000)

for (const theme of ['midnight', 'graphite']) {
  await page.evaluate((value) => {
    const raw = localStorage.getItem('jssandbox:settings.v1')
    const settings = raw ? JSON.parse(raw) : {}
    settings.theme = value
    localStorage.setItem('jssandbox:settings.v1', JSON.stringify(settings))
  }, theme)
  await page.reload()
  await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
  await page.waitForTimeout(2_500)
  console.log(theme, await page.evaluate(() => document.documentElement.dataset.theme))
  await page.screenshot({ path: `screenshots/theme-${theme}.png` })
}

await app.close()
