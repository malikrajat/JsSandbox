import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({
  args: ['.'],
  cwd: process.cwd(),
  timeout: 30_000,
  env: { ...process.env, JSSANDBOX_TIMEOUT_MS: '3000' }
})
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })

async function setCode(text) {
  await page.evaluate((value) => {
    const api = window.__jssandboxMonaco
    const model = api.editor.getEditors()[0].getModel()
    model.setValue(value)
  }, text)
}

async function run() {
  await page.locator('.run-button').click()
}

await page.locator('.switch').click()
await page.waitForTimeout(200)

await setCode('while (true) {}')
await run()
await page.waitForTimeout(5_000)
console.log('--- timeout ---')
console.log(await page.locator('.console-body').innerText())
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))
await page.screenshot({ path: 'screenshots/timeout.png' })

await setCode("setInterval(() => console.log('tick'), 350)\n'timer running'")
await run()
await page.waitForTimeout(1_500)
console.log('\n--- lingering timer ---')
console.log(await page.locator('.console-body').innerText())
await page.locator('button[title^="Clear output"]').click()
await page.waitForTimeout(500)
console.log('\n--- after clear (stops runner) ---')
console.log(await page.locator('.console-body').innerText())
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))

await setCode('6 * 7')
await run()
await page.waitForTimeout(2_000)
console.log('\n--- runs again after cancel ---')
console.log(await page.locator('.console-body').innerText())
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))

const runtimeMarker = await page.evaluate(() => {
  const api = window.__jssandboxMonaco
  return api.editor.getModelMarkers({ owner: 'jssandbox' })
})
console.log('\njssandbox markers:', JSON.stringify(runtimeMarker))

await app.close()
