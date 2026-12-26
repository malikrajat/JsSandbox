import { createServer } from 'node:http'
import { launchApp } from './tauri-harness.mjs'

const release = {
  tag_name: 'v3.0.1',
  html_url: 'https://github.com/malikrajat/JSandbox/releases/tag/v3.0.1',
  body: 'GitHub release notes from the local test server.',
  published_at: '2026-12-01T10:00:00Z',
  assets: [
    {
      name: 'JsSandbox-3.0.1-Setup.exe',
      browser_download_url: 'http://127.0.0.1/jssandbox/JsSandbox-3.0.1-Setup.exe',
      digest: 'sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
    }
  ]
}

const api = createServer((request, response) => {
  if (request.url === '/repos/malikrajat/JSandbox/releases/latest') {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify(release))
    return
  }
  response.writeHead(404)
  response.end('not found')
})
await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve))
const { port } = api.address()

const env = {
  ...process.env,
  JSSANDBOX_ALLOW_INSECURE_UPDATES: '1',
  JSSANDBOX_GITHUB_API_URL: `http://127.0.0.1:${port}`
}
delete env.JSSANDBOX_UPDATE_FEED
env.JSSANDBOX_UPDATE_REPO = 'malikrajat/JSandbox'

const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 30_000, env })
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))

await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.modal-update', { timeout: 20_000 })

console.log('kicker:', await page.locator('.update-kicker').innerText())
console.log('subtitle:', await page.locator('.modal-update .modal-title-group p').innerText())
console.log('buttons:', await page.locator('.update-prompt-actions button').allInnerTexts())
console.log('notes:', await page.locator('.update-notes').innerText())
console.log('published:', await page.locator('.update-date strong').innerText())
console.log('errors:', errors)
await app.close()
api.close()
