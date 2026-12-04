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
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(2_000)

await page.keyboard.press('Control+T')
await page.waitForTimeout(400)
await setCode('const doubled = 21 * 2\ndoubled')
await page.waitForTimeout(3_000)
console.log('tab2 result:', (await page.locator('.console-body').innerText()).replace(/\n/g, ' | '))

await page.keyboard.press('Control+T')
await page.waitForTimeout(400)
await setCode("console.log('third tab')\n'third result'")
await page.waitForTimeout(3_000)

await page.locator('.tab.is-active .tab-name').dblclick()
await page.locator('.tab-rename').fill('Renamed tab')
await page.keyboard.press('Enter')
await page.waitForTimeout(800)
console.log('tabs before reload:', await page.locator('.tab-name').allInnerTexts())

await page.evaluate(() => {
  localStorage.setItem('jssandbox:theme-test-marker', 'ok')
})
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(3_000)
console.log('\n--- after reload ---')
console.log('tabs:', await page.locator('.tab-name').allInnerTexts())
console.log('active:', await page.locator('.tab.is-active .tab-name').innerText())
console.log('editor:', await page.evaluate(() => window.__jssandboxMonaco.editor.getEditors()[0].getModel().getValue()))
console.log('console:', (await page.locator('.console-body').innerText()).replace(/\n/g, ' | '))

await page.locator('.tab', { hasText: 'Snippet 2' }).click()
await page.waitForTimeout(3_000)
console.log('\n--- switched to tab 2 ---')
console.log('editor:', await page.evaluate(() => window.__jssandboxMonaco.editor.getEditors()[0].getModel().getValue()))
console.log('console:', (await page.locator('.console-body').innerText()).replace(/\n/g, ' | '))

await page.locator('.tab', { hasText: 'Renamed tab' }).hover()
await page.locator('.tab', { hasText: 'Renamed tab' }).locator('.tab-close').click({ force: true })
await page.waitForTimeout(1_000)
console.log('\n--- after closing renamed tab ---')
console.log('tabs:', await page.locator('.tab-name').allInnerTexts())
console.log('active:', await page.locator('.tab.is-active .tab-name').innerText())

await page.screenshot({ path: 'screenshots/v2-tabs.png' })
console.log('errors:', errors)
await app.close()
