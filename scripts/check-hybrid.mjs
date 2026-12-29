import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({
  args: ['.'],
  cwd: process.cwd(),
  timeout: 30_000,
  env: { ...process.env, JSSANDBOX_DEBUG: '1' }
})
const proc = app.process()
proc.stdout?.on('data', (chunk) => process.stdout.write(`[main] ${chunk}`))
proc.stderr?.on('data', (chunk) => process.stdout.write(`[main:err] ${chunk}`))
const page = await app.firstWindow()
page.on('pageerror', (error) => console.log('[pageerror]', error.message))

await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(1_000)
await page.selectOption('.runtime-select', 'hybrid')
await page.waitForTimeout(500)
await page.evaluate(() => {
  window.__jssandboxMonaco.editor
    .getEditors()[0]
    .getModel()
    .setValue(
      "console.log('hybrid log')\ndocument.body.innerHTML = '<h1 id=\"hy\">Hi hybrid</h1>'\n'hybrid result'"
    )
})

for (const delay of [1000, 2000, 4000, 6000]) {
  await page.waitForTimeout(delay)
  console.log(`\n--- after ${delay}ms more ---`)
  console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))
  console.log('console:', (await page.locator('.console-body').innerText()).replace(/\n/g, ' | '))
  console.log(
    'preview h1:',
    await page
      .frameLocator('.preview-frame')
      .locator('#hy')
      .innerText()
      .catch(() => '(missing)')
  )
}
await page.screenshot({ path: 'screenshots/hybrid-debug.png' })
await app.close()
