import { _electron as electron } from 'playwright-core'
import { createServer } from 'node:http'

let requests = []
const server = createServer((request, response) => {
  requests.push({ url: request.url, auth: request.headers.authorization })
  if (request.url === '/v1/models') {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(
      JSON.stringify({
        data: [{ id: 'mock-alpha' }, { id: 'mock-beta' }, { id: 'mock-gamma' }]
      })
    )
    return
  }
  response.writeHead(200, { 'content-type': 'application/json' })
  response.end(
    JSON.stringify({ choices: [{ message: { content: 'OK' } }] })
  )
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => {
  errors.push(error.message)
  console.log('[pageerror]', error.message)
})
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate((baseUrl) => {
  localStorage.clear()
  localStorage.setItem(
    'jssandbox:ai-config.v1',
    JSON.stringify({
      provider: 'openai',
      protocol: 'openai',
      baseUrl,
      model: 'mock-alpha',
      systemPrompt: 'Test prompt'
    })
  )
}, `http://127.0.0.1:${port}/v1`)
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => window.jssandbox.setApiKey('openai', 'model-test-key'))
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(1_000)

await page.keyboard.press('Control+,')
await page.waitForSelector('.modal-settings')
await page.locator('.settings-nav-item').nth(4).click()
await page.waitForTimeout(1_500)
console.log('model value:', await page.locator('.model-row input').inputValue())
console.log('model options:', await page.locator('#ai-model-options option').evaluateAll((els) => els.map((el) => el.value)))
console.log('model error:', await page.locator('.form-error').allInnerTexts())
console.log('requests:', requests)
await page.screenshot({ path: 'screenshots/parity-ai-model.png' })

await page.locator('.model-row .icon-button').click()
await page.waitForTimeout(1_000)
console.log('requests after refresh:', requests.length)
await page.evaluate(() => window.jssandbox.clearApiKey('openai'))
console.log('errors:', errors)
await app.close()
server.close()
