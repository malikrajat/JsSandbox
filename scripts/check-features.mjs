import { launchApp } from './tauri-harness.mjs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const root = process.cwd()
await mkdir(join(root, 'screenshots'), { recursive: true })

const app = await launchApp({
  args: ['.'],
  cwd: root,
  timeout: 30_000,
  env: { ...process.env, JSSANDBOX_DEBUG: '1', JSSANDBOX_TIMEOUT_MS: '8000' }
})
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => {
  errors.push(error.stack ?? error.message)
  console.log('[pageerror]', error.message)
})
page.on('console', (message) => {
  if (message.type() === 'error') console.log('[renderer:error]', message.text())
})

async function setCode(text) {
  await page.evaluate((value) => {
    const api = window.__jssandboxMonaco
    const model = api.editor.getEditors()[0].getModel()
    model.setValue(value)
  }, text)
}

async function wait(ms = 3_000) {
  await page.waitForTimeout(ms)
}

await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await wait(4_000)

console.log('--- startup ---')
console.log(await page.locator('.console-body').innerText())
console.log('tabs:', await page.locator('.tab').count())
await page.screenshot({ path: join(root, 'screenshots', 'v2-start.png') })

await page.keyboard.press('Control+T')
await wait(500)
console.log('\n--- new tab ---')
console.log('tabs:', await page.locator('.tab').count())
await setCode("'second tab'")
await wait(3_500)
console.log(await page.locator('.console-body').innerText())

await page.locator('button[title="Snippets"]').click()
await page.waitForSelector('.modal-snippets')
await page.locator('.snippet-save input').fill('Smoke snippet')
await page.locator('.snippet-save .primary-button').click()
await wait(300)
console.log('\n--- snippet library ---')
console.log('cards:', await page.locator('.snippet-card').count())
await page.screenshot({ path: join(root, 'screenshots', 'v2-snippets.png') })
await page.locator('.snippet-card .primary-button').click()
await wait(1_000)
console.log('tabs after opening snippet:', await page.locator('.tab').count())
console.log('modal still open:', await page.locator('.modal-snippets').count())

await page.locator('button[title="Settings"]').click()
await page.waitForSelector('.modal-settings')
await page.getByRole('button', { name: /Appearance/ }).click()
await page.getByRole('button', { name: /Daylight/ }).click()
await wait(300)
console.log('\n--- theme ---')
console.log('theme:', await page.evaluate(() => document.documentElement.dataset.theme))
await page.screenshot({ path: join(root, 'screenshots', 'v2-light.png') })
await page.getByRole('button', { name: /JsSandbox Dark/ }).click()
await wait(200)

await page.getByRole('button', { name: /Environment/ }).click()
await page.getByRole('button', { name: 'Add variable' }).click()
await page.locator('.env-fields input').nth(0).fill('SMOKE_ENV')
await page.locator('.env-fields input').nth(1).fill('hello-env')
await wait(300)
console.log('\n--- environment ---')
console.log('env rows:', await page.locator('.env-row').count())
await page.screenshot({ path: join(root, 'screenshots', 'v2-env.png') })
await page.locator('.modal-settings .modal-head .icon-button').click()
await wait(300)
console.log('env chip:', await page.locator('.env-chip').innerText())

await setCode('process.env.SMOKE_ENV')
await wait(3_500)
console.log('\n--- env value in node ---')
console.log(await page.locator('.console-body').innerText())

await page.selectOption('.runtime-select', 'browser')
await wait(1_000)
await setCode(
  "document.body.innerHTML = '<h1 id=\"demo\">Hello preview</h1>'\nconsole.log('browser log')\n'done'"
)
await wait(4_500)
console.log('\n--- browser runtime ---')
console.log(await page.locator('.console-body').innerText())
const frame = page.frameLocator('.preview-frame')
console.log('preview h1:', await frame.locator('#demo').innerText())
await page.screenshot({ path: join(root, 'screenshots', 'v2-browser.png') })

await page.locator('button[title="AI assistant"]').click()
await wait(500)
console.log('\n--- AI drawer ---')
console.log('setup callout:', await page.locator('.assistant-setup').count())
await page.screenshot({ path: join(root, 'screenshots', 'v2-ai.png') })
await page.locator('button[aria-label="Close assistant"]').click()

await page.locator('button[title="Settings"]').click()
await page.locator('.settings-nav-item').filter({ hasText: 'NPM' }).click()
await wait(500)
console.log('\n--- packages ---')
console.log('workspace:', await page.locator('.workspace-path').innerText())
console.log('log present:', await page.locator('.package-log').count())
await page.screenshot({ path: join(root, 'screenshots', 'v2-packages.png') })

console.log('\nerrors:', errors.length)
await app.close()
