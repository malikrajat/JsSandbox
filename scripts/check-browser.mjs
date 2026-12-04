import { _electron as electron } from 'playwright-core'

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => {
  errors.push(error.message)
  console.log('[pageerror]', error.message)
})

async function setCode(text) {
  await page.evaluate((value) => {
    const api = window.__jssandboxMonaco
    api.editor.getEditors()[0].getModel().setValue(value)
  }, text)
}

await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => {
  localStorage.clear()
  localStorage.setItem(
    'jssandbox:env.v1',
    JSON.stringify([{ id: 'e1', key: 'SMOKE_ENV', value: 'browser-env', enabled: true }])
  )
})
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(2_000)

await page.selectOption('.runtime-select', 'browser')
await page.waitForTimeout(800)
await setCode(
  "console.log('env=' + process.env.SMOKE_ENV)\nconst el = document.createElement('div')\nel.id = 'box'\nel.textContent = 'preview content'\ndocument.body.append(el)\n'browser done'"
)
await page.waitForTimeout(4_000)
console.log('--- browser env + dom ---')
console.log(await page.locator('.console-body').innerText())
console.log('preview:', await page.frameLocator('.preview-frame').locator('#box').innerText())

await page.locator('.preview-toggle').click()
await page.waitForTimeout(300)
console.log('\npreview hidden class:', await page.locator('.preview-pane').getAttribute('class'))
await setCode("console.log('hidden preview log')\n'hidden result'")
await page.waitForTimeout(4_000)
console.log('console while hidden:', (await page.locator('.console-body').innerText()).replace(/\n/g, ' | '))
console.log('iframe count while hidden:', await page.locator('.preview-frame').count())

await page.locator('.preview-toggle').click()
await page.waitForTimeout(500)
console.log('\npreview restored:', await page.frameLocator('.preview-frame').locator('#box').count())

await page.selectOption('.runtime-select', 'node')
await page.waitForTimeout(800)
console.log('\nnode runtime iframe count:', await page.locator('.preview-frame').count())
await setCode('6 * 7')
await page.waitForTimeout(3_000)
console.log('node result:', (await page.locator('.console-body').innerText()).replace(/\n/g, ' | '))

await page.selectOption('.runtime-select', 'browser')
await page.waitForTimeout(800)
await setCode("import fs from 'node:fs'\n'never'")
await page.waitForTimeout(4_000)
console.log('\n--- browser node builtin error ---')
console.log((await page.locator('.console-body').innerText()).slice(0, 900))
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))
await page.screenshot({ path: 'screenshots/v2-browser-error.png' })

console.log('errors:', errors)
await app.close()
