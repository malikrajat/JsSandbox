import { createServer } from 'node:http'
import { join } from 'node:path'
import { launchApp } from './tauri-harness.mjs'

const feed = createServer((_request, response) => {
  response.writeHead(200, { 'content-type': 'application/json' })
  response.end(
    JSON.stringify({
      version: '3.0.1',
      url: 'https://example.com/jssandbox/JsSandbox-3.0.1-Setup.exe',
      sha256: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      notes: 'Packaged update prompt smoke test.',
      publishedAt: '2026-12-01'
    })
  )
})
await new Promise((resolve) => feed.listen(0, '127.0.0.1', resolve))
const { port } = feed.address()

const app = await launchApp({
  executablePath: join(process.cwd(), 'src-tauri', 'target', 'release', 'jssandbox.exe'),
  args: [],
  timeout: 60_000,
  env: {
    ...process.env,
    JSSANDBOX_ALLOW_INSECURE_UPDATES: '1',
    JSSANDBOX_UPDATE_FEED: `http://127.0.0.1:${port}/update.json`
  }
})
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => {
  errors.push(error.message)
  console.log('[pageerror]', error.message)
})

await page.waitForSelector('.monaco-editor', { timeout: 30_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 30_000 })
await page.waitForSelector('.modal-update', { timeout: 30_000 })
console.log(
  'packaged update title:',
  await page.locator('.modal-update .modal-title-group p').innerText()
)
console.log(
  'packaged update buttons:',
  await page.locator('.update-prompt-actions button').allInnerTexts()
)
console.log(
  'accent:',
  await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
  )
)
await page.screenshot({ path: 'screenshots/packaged-update.png' })
await page.getByRole('button', { name: 'Remind me later' }).click()
await page.waitForTimeout(250)

const notificationResult = await page.evaluate(() =>
  window.jssandbox.notifyUpdate({ version: '3.0.1', notes: 'Packaged notification smoke test' })
)
console.log('packaged native notification accepted:', notificationResult)

await page.locator('.brand-home').click()
await page.waitForSelector('.modal-about', { timeout: 10_000 })
console.log('packaged about version:', await page.locator('.about-version').innerText())
await page.getByRole('tab', { name: 'Developer & hire' }).click()
console.log('packaged developer:', await page.locator('.developer-head h3').innerText())
console.log('packaged availability:', await page.locator('.availability-chip').innerText())
await page.getByRole('tab', { name: 'References' }).click()
console.log('packaged references:', await page.locator('.reference-card').count())
await page.locator('.modal-about .modal-head .icon-button').click()
console.log('errors:', errors)
await app.close()
feed.close()
