import { _electron as electron } from 'playwright-core'
import { createServer } from 'node:http'
import { join } from 'node:path'

const requests = []
const server = createServer((request, response) => {
  let body = ''
  request.on('data', (chunk) => {
    body += chunk
  })
  request.on('end', () => {
    requests.push({
      url: request.url,
      authorization: request.headers.authorization,
      body: body ? JSON.parse(body) : null
    })

    if (request.url !== '/v1/chat/completions') {
      if (request.url === '/v1/models') {
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(
          JSON.stringify({ data: [{ id: 'mock-model' }, { id: 'mock-model-2' }] })
        )
        return
      }
      response.writeHead(404, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ error: { message: 'not found' } }))
      return
    }

    const content =
      'Here is a snippet you can run:\n```js\nconsole.log("hello from mock ai")\n```\nIt prints a greeting.'
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(
      JSON.stringify({
        id: 'mock',
        choices: [{ index: 0, message: { role: 'assistant', content } }]
      })
    )
  })
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
console.log('mock server on', port)

const app = await electron.launch({
  args: ['.'],
  cwd: process.cwd(),
  timeout: 30_000,
  env: { ...process.env, JSSANDBOX_DEBUG: '1' }
})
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
      model: 'mock-model',
      systemPrompt: 'You are a test assistant.'
    })
  )
}, `http://127.0.0.1:${port}/v1`)
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => window.jssandbox.clearApiKey('openai').catch(() => undefined))
await page.waitForTimeout(1_500)

await page.locator('button[title="Settings"]').click()
await page.waitForSelector('.modal-settings')
await page.locator('.settings-nav-item').filter({ hasText: 'AI' }).click()
await page.waitForTimeout(500)
console.log('key status before:', await page.locator('.ai-key-status').innerText())
await page.locator('.key-input-wrap input').fill('test-key-123')
await page.locator('.key-row > .primary-button').click()
await page.waitForTimeout(1_000)
console.log('key status after:', await page.locator('.ai-key-status').innerText())
console.log('status message:', await page.locator('.form-success').allInnerTexts())

await page.getByRole('button', { name: 'Test connection' }).click()
await page.waitForTimeout(3_000)
console.log('test result:', await page.locator('.form-success').allInnerTexts())
console.log('test error:', await page.locator('.form-error').allInnerTexts())
await page.screenshot({ path: 'screenshots/v2-ai-settings.png' })
await page.locator('.modal-settings .modal-head .icon-button').click()
await page.waitForTimeout(300)

await page.locator('button[title="AI assistant"]').click()
await page.waitForSelector('.assistant-drawer')
await page.locator('.assistant-input').fill('Write a greeting')
await page.locator('.assistant-composer-foot .primary-button').click()
await page.waitForTimeout(3_000)
console.log('\n--- assistant reply ---')
console.log((await page.locator('.assistant-message-text').last().innerText()).slice(0, 500))
console.log('actions:', await page.locator('.assistant-message-actions').allInnerTexts())
await page.screenshot({ path: 'screenshots/v2-ai-chat.png' })

await page.getByRole('button', { name: 'Replace code' }).click()
await page.waitForTimeout(3_500)
console.log('\n--- code after insert ---')
console.log(await page.evaluate(() => window.__jssandboxMonaco.editor.getEditors()[0].getModel().getValue()))
console.log(await page.locator('.console-body').innerText())

console.log('\nrequests seen:', requests.length)
console.log('auth:', requests[0]?.authorization)
console.log('model:', requests[0]?.body?.model)
console.log('system:', requests[0]?.body?.messages?.[0])

await page.evaluate(() => window.jssandbox.clearApiKey('openai'))
console.log('errors:', errors)
await app.close()
server.close()
