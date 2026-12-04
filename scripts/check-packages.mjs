import { _electron as electron } from 'playwright-core'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const workspace = await mkdtemp(join(tmpdir(), 'jssandbox-pkg-test-'))
console.log('workspace:', workspace)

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
await page.evaluate((dir) => {
  localStorage.clear()
  localStorage.setItem('jssandbox:cwd', dir)
}, workspace)
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(2_000)

await page.locator('button[title="Settings"]').click()
await page.waitForSelector('.modal-settings')
await page.locator('.settings-nav-item').filter({ hasText: 'NPM' }).click()
await page.waitForTimeout(800)
console.log('workspace path:', await page.locator('.workspace-path').innerText())

await page.locator('.package-install-row .text-input').fill('ms@2.1.3')
await page.locator('.package-install-row .primary-button').click()

let finished = false
for (let attempt = 0; attempt < 120; attempt += 1) {
  await page.waitForTimeout(1_000)
  const busy = await page.locator('.package-log-head .inline-spinner').count()
  if (busy === 0) {
    finished = true
    break
  }
}
console.log('finished:', finished)
console.log('error:', await page.locator('.form-error').allInnerTexts())
console.log('packages:', await page.locator('.package-row').allInnerTexts())
console.log('log:', (await page.locator('.package-log').innerText()).slice(-1200))
await page.screenshot({ path: 'screenshots/v2-install.png' })

await page.locator('.modal-settings .modal-head .icon-button').click()
await page.waitForTimeout(300)
await page.evaluate(() => {
  const api = window.__jssandboxMonaco
  api.editor.getEditors()[0].getModel().setValue("import ms from 'ms'\nms(60000)")
})
await page.waitForTimeout(4_500)
console.log('\n--- import installed package ---')
console.log(await page.locator('.console-body').innerText())
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))
await page.screenshot({ path: 'screenshots/v2-installed-import.png' })

try {
  const pkg = await readFile(join(workspace, 'package.json'), 'utf8')
  console.log('\npackage.json:', pkg)
} catch (error) {
  console.log('could not read package.json', error)
}

console.log('errors:', errors)
await app.close()
await rm(workspace, { recursive: true, force: true })
console.log('removed workspace')
