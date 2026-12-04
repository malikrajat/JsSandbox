import { _electron as electron } from 'playwright-core'
import { createServer } from 'node:http'

let captured = null
const server = createServer((request, response) => {
  let body = ''
  request.on('data', (chunk) => {
    body += chunk
  })
  request.on('end', () => {
    captured = {
      url: request.url,
      headers: request.headers,
      body: body ? JSON.parse(body) : null
    }
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(
      JSON.stringify({
        content: [{ type: 'text', text: 'Anthropic mock reply with code ```js 1 + 1 ```' }]
      })
    )
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate((baseUrl) => {
  localStorage.clear()
  localStorage.setItem(
    'jssandbox:ai-config.v1',
    JSON.stringify({
      provider: 'anthropic',
      protocol: 'anthropic',
      baseUrl,
      model: 'mock-claude',
      systemPrompt: 'Anthropic system prompt'
    })
  )
}, `http://127.0.0.1:${port}`)
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => window.jssandbox.setApiKey('anthropic', 'anthropic-test-key'))
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(1_500)

await page.locator('button[title="AI assistant"]').click()
await page.locator('.assistant-input').fill('Say hi')
await page.locator('.assistant-composer-foot .primary-button').click()
await page.waitForTimeout(2_500)
console.log('reply:', await page.locator('.assistant-message-text').last().innerText())
console.log('captured url:', captured.url)
console.log('x-api-key:', captured.headers['x-api-key'])
console.log('anthropic-version:', captured.headers['anthropic-version'])
console.log('model:', captured.body.model)
console.log('system:', captured.body.system)
console.log('messages:', JSON.stringify(captured.body.messages))

await page.evaluate(() => window.jssandbox.clearApiKey('anthropic'))
await app.close()
server.close()
