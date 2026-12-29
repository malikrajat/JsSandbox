import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchApp } from './tauri-harness.mjs'

const workspace = await mkdtemp(join(tmpdir(), 'jssandbox-growth-'))
const filePath = join(workspace, 'growth-file.js')
const fileInitial = "console.log('disk-initial')\n"
await writeFile(filePath, fileInitial, 'utf8')

const requests = []
const server = createServer((request, response) => {
  let body = ''
  request.on('data', (chunk) => {
    body += chunk
  })
  request.on('end', () => {
    let parsed = null
    try {
      parsed = body ? JSON.parse(body) : null
    } catch {
      parsed = null
    }
    requests.push({ url: request.url, body: parsed })

    if (request.url === '/v1/models') {
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ data: [{ id: 'mock-model' }] }))
      return
    }
    if (request.url !== '/v1/chat/completions') {
      response.writeHead(404, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ error: { message: 'not found' } }))
      return
    }
    const messages = parsed?.messages ?? []
    const text = String(messages[messages.length - 1]?.content ?? '')
    let content = 'Mock reply received.'
    if (text.includes('Explain what happened in this run')) {
      content =
        'Mock explanation: the run logged output, then failed with a TypeError. Check the undefined value before reading a property.'
    } else if (text.includes('Fix the error in this snippet')) {
      content =
        "Here is the fixed snippet:\n```js\nconst user = { name: 'Rajat' }\nconsole.log(user.name)\n```\nIt now reads a property from a defined object."
    } else if (text.includes('PRIVACY_MARKER')) {
      content = 'Privacy reply received.'
    }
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
const baseUrl = `http://127.0.0.1:${port}/v1`

let app
try {
  app = await launchApp({
    executablePath: join(process.cwd(), 'src-tauri', 'target', 'debug', 'jssandbox.exe'),
    timeout: 30_000
  })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (error) => {
    if (!/reading 'plugins'/.test(error.message)) errors.push(error.message)
  })

  await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
  const localStorageSnapshot = await page.evaluate(() =>
    Object.fromEntries(Object.entries(localStorage))
  )

  await page.evaluate(
    ({ baseUrl }) => {
      localStorage.clear()
      localStorage.setItem(
        'jssandbox:settings.v1',
        JSON.stringify({ autoRun: false, autoUpdates: false, autoSave: false })
      )
      localStorage.setItem(
        'jssandbox:env.v1',
        JSON.stringify([
          {
            id: 'env-1',
            key: 'API_TOKEN',
            value: 'super-secret-value',
            enabled: true,
            secret: true
          }
        ])
      )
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
    },
    { baseUrl }
  )
  await page.reload()
  await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
  await page.evaluate(() => window.jssandbox.setApiKey('openai', 'growth-test-key'))
  await page.reload()
  await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
  await page.waitForTimeout(700)

  const dismissModals = async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const backdrop = page.locator('.modal-backdrop').first()
      if (!(await backdrop.count()) || !(await backdrop.isVisible().catch(() => false))) return
      if (await page.locator('.modal-update').count()) {
        await page.getByRole('button', { name: 'Remind me later' }).click()
      } else {
        await page.locator('.modal-backdrop .modal-head .icon-button').first().click()
      }
      await page.waitForTimeout(200)
    }
  }
  await dismissModals()

  const setCode = async (code) => {
    await page.evaluate((value) => {
      window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
    }, code)
    await page.waitForTimeout(250)
  }
  const getCode = () =>
    page.evaluate(() => window.__jssandboxMonaco.editor.getEditors()[0].getModel().getValue())
  const runAndWait = async (ms = 2600) => {
    await page.locator('.run-button').click()
    await page.waitForTimeout(ms)
  }
  const openPalette = async (query) => {
    await page.keyboard.press('Control+Shift+P')
    await page.waitForSelector('.palette')
    await page.locator('.palette-input').fill(query)
    await page.waitForTimeout(150)
  }
  const closeModal = async (selector) => {
    await page.locator(`${selector} .modal-head .icon-button`).first().click()
    await page.waitForTimeout(200)
  }
  const waitForRequest = async (predicate, timeoutMs = 10_000) => {
    const started = Date.now()
    while (Date.now() - started < timeoutMs) {
      const found = [...requests].reverse().find((request) => predicate(request))
      if (found) return found
      await page.waitForTimeout(150)
    }
    throw new Error('Timed out waiting for a mock AI request')
  }

  // ------------------------------------------------------------------ TRU-06 offline indicator & guarantees
  assert.match(await page.locator('.network-chip').innerText(), /Online/)
  await page.locator('.network-chip').click()
  await page.waitForSelector('.modal-offline')
  const offlineText = await page.locator('.modal-offline .modal-body').innerText()
  assert.match(offlineText, /Available offline/)
  assert.match(offlineText, /Needs a connection/)
  assert.match(offlineText, /Node\.js, Browser and Hybrid runs/)
  assert.match(offlineText, /Cloud AI provider requests/)
  await closeModal('.modal-offline')

  await page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await page.waitForTimeout(200)
  assert.match(await page.locator('.network-chip').innerText(), /Offline/)
  await page.locator('button[title="AI assistant"]').click()
  await page.waitForSelector('.assistant-drawer')
  await page.waitForSelector('.assistant-offline-note')
  assert.match(
    await page.locator('.assistant-offline-note').innerText(),
    /Offline: cloud AI providers/
  )
  await page.locator('button[title="Close assistant"]').click()
  await page.waitForTimeout(200)
  await page.locator('button[title="Settings"]').click()
  await page.waitForSelector('.modal-settings')
  await page.waitForSelector('.settings-offline-banner')
  await page
    .locator('.modal-settings .settings-nav-item')
    .filter({ hasText: 'Packages and .npmrc' })
    .click()
  await page.waitForSelector('.npm-offline-note')
  await page
    .locator('.modal-settings .settings-nav-item')
    .filter({ hasText: 'Bring your own key' })
    .click()
  await page.waitForSelector('.ai-offline-note')
  await closeModal('.modal-settings')
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await page.waitForTimeout(200)
  assert.match(await page.locator('.network-chip').innerText(), /Online/)

  // ------------------------------------------------------------------ UX-05 high contrast and reduced motion
  await page.locator('button[title="Settings"]').click()
  await page.waitForSelector('.modal-settings')
  await page
    .locator('.modal-settings .settings-nav-item')
    .filter({ hasText: 'Theme, font and bars' })
    .click()
  await page.waitForSelector('.modal-settings')
  await page.getByRole('switch', { name: 'High contrast' }).click()
  await page.getByRole('switch', { name: 'Reduce motion' }).click()
  await page.waitForTimeout(200)
  const dataset = await page.evaluate(() => ({
    highContrast: document.documentElement.dataset.highContrast,
    reduceMotion: document.documentElement.dataset.reduceMotion,
    border: getComputedStyle(document.documentElement).getPropertyValue('--border').trim(),
    focus: getComputedStyle(document.documentElement).getPropertyValue('--text').trim()
  }))
  assert.equal(dataset.highContrast, 'true')
  assert.equal(dataset.reduceMotion, 'true')
  assert.equal(dataset.border, '#7d8fa8')
  assert.match(dataset.focus.toLowerCase(), /^#fff(?:fff)?$/)
  const savedSettings = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('jssandbox:settings.v1') || '{}')
  )
  assert.equal(savedSettings.highContrast, true)
  assert.equal(savedSettings.reduceMotion, true)
  await page.getByRole('switch', { name: 'High contrast' }).click()
  await page.getByRole('switch', { name: 'Reduce motion' }).click()
  await page.waitForTimeout(150)
  const datasetOff = await page.evaluate(() => ({
    highContrast: document.documentElement.dataset.highContrast,
    reduceMotion: document.documentElement.dataset.reduceMotion
  }))
  assert.equal(datasetOff.highContrast, 'false')
  assert.equal(datasetOff.reduceMotion, 'false')
  await closeModal('.modal-settings')

  // ------------------------------------------------------------------ LRN-01 guided tour
  await openPalette('guided tour')
  await page.locator('.palette-row', { hasText: 'Start guided tour' }).click()
  await page.waitForSelector('.guided-tour')
  assert.match(await page.locator('.guided-tour').innerText(), /guided tour · 1 of 6/i)
  assert.match(await page.locator('.guided-tour').innerText(), /Write your snippet/)
  await page.locator('.tour-next').click()
  await page.waitForTimeout(150)
  assert.match(await page.locator('.guided-tour').innerText(), /guided tour · 2 of 6/i)
  assert.match(await page.locator('.guided-tour').innerText(), /Run and stop/)
  await page.locator('.guided-tour').getByRole('button', { name: 'Skip', exact: true }).click()
  await page.waitForTimeout(150)
  assert.equal(await page.locator('.guided-tour').count(), 0)
  const dismissedTour = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('jssandbox:tours.v1') || '{}')
  )
  assert.equal(dismissedTour.dismissed, true)
  await openPalette('guided tour')
  await page.locator('.palette-row', { hasText: 'Start guided tour' }).click()
  await page.waitForSelector('.guided-tour')
  for (let step = 0; step < 10; step += 1) {
    if ((await page.locator('.tour-next').innerText()).trim() === 'Finish') break
    await page.locator('.tour-next').click()
    await page.waitForTimeout(80)
  }
  await page.locator('.tour-next').click()
  await page.waitForTimeout(150)
  assert.equal(await page.locator('.guided-tour').count(), 0)
  const completedTour = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('jssandbox:tours.v1') || '{}')
  )
  assert.equal(completedTour.completed, true)

  // ------------------------------------------------------------------ SHR-03 embed snippet
  await setCode(
    "const el = document.createElement('div')\nel.id = 'embed-root'\nel.textContent = 'embed-preview-ok'\ndocument.body.appendChild(el)\nconsole.log('embed-log-ok')\n2 + 3"
  )
  await openPalette('embed')
  await page.locator('.palette-row', { hasText: 'Generate embed code' }).click()
  await page.waitForSelector('.modal-embed')
  const embedValue = await page.locator('.embed-snippet').inputValue()
  assert.match(embedValue, /^<iframe /)
  assert.match(embedValue, /sandbox="allow-scripts/)
  assert.match(embedValue, /srcdoc="&lt;!doctype html&gt;/)
  assert.equal(embedValue.includes('allow-same-origin'), false)
  assert.equal(embedValue.includes('https://'), false)
  const embedFrame = page.frameLocator('.embed-preview-frame')
  await embedFrame.locator('#embed-root').waitFor({ timeout: 10_000 })
  assert.match(await embedFrame.locator('#embed-root').innerText(), /embed-preview-ok/)
  await page.waitForFunction(
    () => document.querySelector('.embed-preview-output')?.textContent?.includes('embed-log-ok'),
    null,
    { timeout: 8_000 }
  )
  assert.match(await page.locator('.embed-preview-output').innerText(), /embed-log-ok/)
  await closeModal('.modal-embed')

  // ------------------------------------------------------------------ AI-08 privacy guard & payload preview
  await setCode(
    "const token = 'sk-proj-abc1234567890abcdef1234567890'\nconst leaked = 'super-secret-value'\nconsole.log('PRIVACY_CODE', leaked)\n"
  )
  await page.locator('button[title="AI assistant"]').click()
  await page.waitForSelector('.assistant-drawer')
  await page
    .locator('.assistant-input')
    .fill('PRIVACY_MARKER please check sk-proj-abc1234567890abcdef1234567890')
  await page.locator('.assistant-composer-foot .primary-button').click()
  await page.waitForSelector('.modal-ai-payload')
  const payloadText = await page.locator('.ai-payload-json').inputValue()
  assert.match(payloadText, /\[REDACTED\]/)
  assert.equal(payloadText.includes('super-secret-value'), false)
  assert.equal(payloadText.includes('sk-proj-abc1234567890abcdef1234567890'), false)
  assert.match(await page.locator('.privacy-summary').innerText(), /Privacy guard redacted/)
  assert.match(await page.locator('.privacy-summary').innerText(), /Environment secret/)
  await page.getByRole('button', { name: 'Send redacted payload' }).click()
  await page.waitForSelector('.assistant-message.assistant')
  await page.waitForSelector('.assistant-privacy-note')
  assert.match(await page.locator('.assistant-privacy-note').innerText(), /Privacy guard redacted/)
  const privacyRequest = await waitForRequest((request) =>
    JSON.stringify(request.body ?? {}).includes('PRIVACY_MARKER')
  )
  const privacyBody = JSON.stringify(privacyRequest.body)
  assert.equal(privacyBody.includes('super-secret-value'), false)
  assert.equal(privacyBody.includes('sk-proj-abc1234567890abcdef1234567890'), false)
  assert.match(privacyBody, /\[REDACTED\]/)
  await page.locator('.assistant-head').getByRole('button', { name: 'Clear chat' }).click()
  await page.locator('button[title="Close assistant"]').click()
  await page.waitForTimeout(250)

  // ------------------------------------------------------------------ AI-02 explain this run
  await setCode('const user = undefined\nconsole.log(user.name)\n')
  await runAndWait()
  assert.match(await page.locator('.console-body').innerText(), /TypeError/)
  await page.locator('.console-explain-run').click()
  await page.waitForSelector('.assistant-message.assistant', { timeout: 10_000 })
  await page.waitForFunction(
    () =>
      document
        .querySelector('.assistant-message.assistant')
        ?.textContent?.includes('Mock explanation'),
    null,
    { timeout: 10_000 }
  )
  assert.match(
    await page.locator('.assistant-message.assistant').last().innerText(),
    /Mock explanation/
  )
  const explainRequest = await waitForRequest((request) =>
    JSON.stringify(request.body ?? {}).includes('Explain what happened in this run')
  )
  const explainText = JSON.stringify(explainRequest.body)
  assert.match(explainText, /Status: error/)
  assert.match(explainText, /TypeError/)
  await page.locator('.assistant-head').getByRole('button', { name: 'Clear chat' }).click()
  await page.locator('button[title="Close assistant"]').click()
  await page.waitForTimeout(250)

  // ------------------------------------------------------------------ AI-03 fix from error + verify
  await runAndWait()
  await page.getByRole('button', { name: 'Explain this error' }).click()
  await page.waitForSelector('.error-explainer')
  await page.getByRole('button', { name: 'Fix with AI' }).click()
  await page.waitForSelector('.assistant-diff', { timeout: 10_000 })
  await page.waitForFunction(
    () =>
      document
        .querySelector('.assistant-message.assistant')
        ?.textContent?.includes('fixed snippet'),
    null,
    { timeout: 10_000 }
  )
  const fixRequest = await waitForRequest((request) =>
    JSON.stringify(request.body ?? {}).includes('Fix the error in this snippet')
  )
  assert.match(JSON.stringify(fixRequest.body), /Error to fix/)
  await page.getByRole('button', { name: 'Replace code' }).click()
  await page.waitForSelector('.assistant-verification.is-passed', { timeout: 15_000 })
  assert.match(await page.locator('.assistant-verification').innerText(), /Fix verified/)
  assert.match(await page.locator('.assistant-verification').innerText(), /error is gone/i)
  await page.waitForTimeout(600)
  assert.match(await getCode(), /Rajat/)
  assert.match(await page.locator('.console-body').innerText(), /Rajat/)
  await page.locator('button[title="Close assistant"]').click()
  await page.waitForTimeout(200)

  // ------------------------------------------------------------------ PRJ-01 dirty state, autosave, external changes
  const reloadTabs = async () => {
    await page.evaluate(
      ({ filePath, fileInitial }) => {
        localStorage.setItem(
          'jssandbox:tabs.v2',
          JSON.stringify({
            tabs: [
              {
                id: 'growth-file-tab',
                name: 'growth-file.js',
                code: fileInitial,
                language: 'javascript',
                runtime: 'node',
                preview: false,
                filePath,
                savedCode: fileInitial
              }
            ],
            activeId: 'growth-file-tab'
          })
        )
      },
      { filePath, fileInitial }
    )
    await page.reload()
    await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
    await page.waitForTimeout(800)
    await dismissModals()
  }
  await reloadTabs()
  assert.equal(await page.locator('.tab-dirty').count(), 0)

  // External change on a clean tab reloads from disk.
  await writeFile(filePath, "console.log('disk-external-1')\n", 'utf8')
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.waitForFunction(
    () =>
      window.__jssandboxMonaco.editor
        .getEditors()[0]
        .getModel()
        .getValue()
        .includes('disk-external-1'),
    null,
    { timeout: 8_000 }
  )
  assert.match(
    await page
      .locator('.app-toast')
      .innerText()
      .catch(() => ''),
    /Reloaded|disk/
  )
  assert.equal(await page.locator('.tab-dirty').count(), 0)

  // Local edit shows dirty state.
  await setCode("console.log('local-edit-dirty')\n")
  assert.ok((await page.locator('.tab.is-dirty').count()) >= 1)
  assert.ok((await page.locator('.tab-dirty').count()) >= 1)

  // Enabling auto-save writes the file back and clears dirty state.
  await page.locator('button[title="Settings"]').click()
  await page.waitForSelector('.modal-settings')
  await page
    .locator('.modal-settings .settings-nav-item')
    .filter({ hasText: 'Behavior and defaults' })
    .click()
  await page.getByRole('switch', { name: 'Auto-save files' }).click()
  await closeModal('.modal-settings')
  await page.waitForTimeout(1_600)
  assert.equal(await readFile(filePath, 'utf8'), "console.log('local-edit-dirty')\n")
  await page.waitForFunction(() => document.querySelectorAll('.tab-dirty').length === 0, null, {
    timeout: 5_000
  })
  const savedTabs = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('jssandbox:tabs.v2') || '{}')
  )
  assert.match(JSON.stringify(savedTabs), /local-edit-dirty/)

  // Restore the profile's pre-check local storage before closing the app.
  await page.evaluate((entries) => {
    localStorage.clear()
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value)
  }, localStorageSnapshot)
  await page.reload()
  await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
  await page.waitForTimeout(400)

  console.log('Phase 9 growth-wave checks passed')
  if (errors.length > 0) console.log('page errors:', errors)
} finally {
  if (app) {
    try {
      const page = await app.firstWindow()
      await page.evaluate(() => window.jssandbox.clearApiKey('openai')).catch(() => undefined)
    } catch {
      // Ignore cleanup failures.
    }
    await app.close()
  }
  server.close()
  await rm(workspace, { recursive: true, force: true })
}
