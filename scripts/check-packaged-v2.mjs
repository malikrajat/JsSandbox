import { launchApp } from './tauri-harness.mjs'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const root = process.cwd()
const executablePath = join(root, 'src-tauri', 'target', 'release', 'jssandbox.exe')
const workspace = await mkdtemp(join(tmpdir(), 'jssandbox-packaged-test-'))

let aiRequests = 0
const server = createServer((request, response) => {
  let body = ''
  request.on('data', (chunk) => {
    body += chunk
  })
  request.on('end', () => {
    aiRequests += 1
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(
      JSON.stringify({
        choices: [
          {
            message: {
              role: 'assistant',
              content: 'Packaged AI reply with code:\n```js\nconsole.log("packaged ai")\n```'
            }
          }
        ]
      })
    )
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port

const app = await launchApp({
  executablePath,
  args: [],
  timeout: 60_000,
  env: { ...process.env, JSSANDBOX_DEBUG: '1', JSSANDBOX_TIMEOUT_MS: '8000' }
})
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => {
  errors.push(error.message)
  console.log('[pageerror]', error.message)
})
page.on('console', (message) => {
  if (message.type() === 'error') console.log('[renderer:error]', message.text())
})

async function setCode(text) {
  await page.evaluate((value) => {
    const api = window.__jssandboxMonaco
    api.editor.getEditors()[0].getModel().setValue(value)
  }, text)
}

await page.waitForSelector('.monaco-editor', { timeout: 30_000 })
await page.evaluate(
  ({ dir, baseUrl }) => {
    localStorage.clear()
    localStorage.setItem('jssandbox:cwd', dir)
    localStorage.setItem(
      'jssandbox:ai-config.v1',
      JSON.stringify({
        provider: 'openai',
        protocol: 'openai',
        baseUrl,
        model: 'packaged-mock',
        systemPrompt: 'Packaged test assistant.'
      })
    )
  },
  { dir: workspace, baseUrl: `http://127.0.0.1:${port}/v1` }
)
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 30_000 })
await page.waitForTimeout(3_000)

console.log('--- packaged startup ---')
console.log(await page.locator('.console-body').innerText())
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))

await page.selectOption('.runtime-select', 'browser')
await page.waitForTimeout(800)
await setCode(
  "document.body.innerHTML = '<h1 id=\"packaged-preview\">Packaged preview</h1>'\nconsole.log('packaged browser log')\n'packaged browser result'"
)
await page.waitForTimeout(4_500)
console.log('\n--- packaged browser ---')
console.log((await page.locator('.console-body').innerText()).replace(/\n/g, ' | '))
const frame = page.frameLocator('.preview-frame')
console.log(
  'preview text:',
  await frame
    .locator('#packaged-preview')
    .innerText()
    .catch(() => '(missing)')
)
await page.screenshot({ path: join(root, 'screenshots', 'packaged-browser.png') })

await page.selectOption('.runtime-select', 'node')
await page.waitForTimeout(600)
await page.locator('button[title="Settings"]').click()
await page.waitForSelector('.modal-settings')
await page.locator('.settings-nav-item').filter({ hasText: 'NPM' }).click()
await page.waitForTimeout(600)
console.log('\n--- packaged package install ---')
console.log('workspace:', await page.locator('.workspace-path').innerText())
await page.locator('.package-install-row .text-input').fill('ms@2.1.3')
await page.locator('.package-install-row .primary-button').click()
for (let attempt = 0; attempt < 120; attempt += 1) {
  await page.waitForTimeout(1_000)
  if ((await page.locator('.package-log-head .inline-spinner').count()) === 0) break
}
console.log('packages:', await page.locator('.package-row').allInnerTexts())
console.log('error:', await page.locator('.form-error').allInnerTexts())
await page.locator('.modal-settings .modal-head .icon-button').click()
await page.waitForTimeout(300)
await setCode("import ms from 'ms'\nms(120000)")
await page.waitForTimeout(4_000)
console.log(
  'npm import result:',
  (await page.locator('.console-body').innerText()).replace(/\n/g, ' | ')
)

await page.locator('button[title="Settings"]').click()
await page.waitForSelector('.modal-settings')
await page.locator('.settings-nav-item').filter({ hasText: 'AI' }).click()
await page.waitForTimeout(500)
await page.locator('.key-input-wrap input').fill('packaged-key')
await page.locator('.key-row > .primary-button').click()
await page.waitForTimeout(1_000)
console.log('\n--- packaged AI key ---')
console.log('key status:', await page.locator('.ai-key-status').innerText())
await page.locator('.modal-settings .modal-head .icon-button').click()
await page.waitForTimeout(300)
await page.locator('button[title="AI assistant"]').click()
await page.locator('.assistant-input').fill('Hello packaged AI')
await page.locator('.assistant-composer-foot .primary-button').click()
await page.waitForTimeout(3_000)
console.log('ai reply:', await page.locator('.assistant-message-text').last().innerText())
console.log('ai requests:', aiRequests)
await page.screenshot({ path: join(root, 'screenshots', 'packaged-ai.png') })
await page.locator('button[aria-label="Close assistant"]').click()

await page.selectOption('.language-select', 'tsx')
await page.selectOption('.runtime-select', 'browser')
await page.waitForTimeout(600)
await setCode(`import React from 'react'
import { createRoot } from 'react-dom/client'
console.log('packaged react loaded')
createRoot(document.getElementById('root')!).render(<h1 id="packaged-react">Packaged React</h1>)
'packaged react done'`)
await page.waitForTimeout(5_000)
console.log('\n--- packaged React preview ---')
console.log((await page.locator('.console-body').innerText()).replace(/\n/g, ' | '))
console.log(
  'react preview:',
  await page
    .frameLocator('.preview-frame')
    .locator('#packaged-react')
    .innerText()
    .catch(() => '(missing)')
)
await page.screenshot({ path: join(root, 'screenshots', 'packaged-react.png') })

await page.evaluate(() => window.jssandbox.clearApiKey('openai'))
console.log('\nerrors:', errors)
await app.close()
server.close()
await rm(workspace, { recursive: true, force: true })
console.log('done')
