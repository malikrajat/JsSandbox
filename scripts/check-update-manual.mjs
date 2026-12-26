import { createServer } from 'node:http'
import { launchApp } from './tauri-harness.mjs'

const feed = createServer((_request, response) => {
  response.writeHead(200, { 'content-type': 'application/json' })
  response.end(
    JSON.stringify({
      version: '3.0.1',
      url: 'https://example.com/jssandbox/JsSandbox-3.0.1-Setup.exe',
      sha256: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      notes: 'Settings update check test.',
      publishedAt: '2026-11-24'
    })
  )
})
await new Promise((resolve) => feed.listen(0, '127.0.0.1', resolve))
const { port } = feed.address()

const app = await launchApp({
  args: ['.'],
  cwd: process.cwd(),
  timeout: 30_000,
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

await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.modal-update', { timeout: 20_000 })
await page.getByRole('button', { name: 'Remind me later' }).click()
await page.waitForTimeout(300)

await page.keyboard.press('Control+,')
await page.waitForSelector('.modal-settings', { timeout: 10_000 })
await page.locator('.settings-nav-item').filter({ hasText: 'Advanced' }).click()
await page.getByRole('button', { name: 'Check for updates' }).click()
await page.waitForSelector('.update-check .primary-button', { timeout: 20_000 })
console.log('settings message:', await page.locator('.update-message').innerText())
console.log('review button:', await page.locator('.update-check .primary-button').innerText())
await page.locator('.update-check .primary-button').click()
await page.waitForSelector('.modal-update', { timeout: 10_000 })
console.log('settings opened prompt:', await page.locator('.modal-update').count())
console.log('settings closed:', await page.locator('.modal-settings').count())
await page.getByRole('button', { name: 'Remind me later' }).click()
await page.waitForTimeout(300)

await page.evaluate(() =>
  window.__TAURI_INTERNALS__.invoke('plugin:event|emit', {
    event: 'updates:open',
    payload: null
  })
)
await page.waitForSelector('.modal-update', { timeout: 10_000 })
console.log('notification click opened prompt:', await page.locator('.modal-update').count())
await page.locator('.modal-update .modal-head .icon-button').click()
console.log('errors:', errors)
await app.close()
feed.close()
