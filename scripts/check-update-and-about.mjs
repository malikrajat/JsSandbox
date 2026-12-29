import { createServer } from 'node:http'
import { launchApp } from './tauri-harness.mjs'

const updateFeed = createServer((_request, response) => {
  response.writeHead(200, { 'content-type': 'application/json' })
  response.end(
    JSON.stringify({
      version: '3.0.1',
      url: 'https://example.com/jssandbox/JsSandbox_3.0.1_x64-setup.exe',
      sha256: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      notes:
        'Tauri 2 desktop shell with the same JsSandbox interface.\nFaster hybrid runtime and package-aware TypeScript.\nFirst-launch import of 2.x tabs, snippets and settings.',
      publishedAt: '2026-12-13'
    })
  )
})
await new Promise((resolve) => updateFeed.listen(0, '127.0.0.1', resolve))
const { port } = updateFeed.address()

const app = await launchApp({
  args: ['.'],
  cwd: process.cwd(),
  timeout: 30_000,
  env: {
    ...process.env,
    JSSANDBOX_ALLOW_INSECURE_UPDATES: '1',
    JSSANDBOX_UPDATE_FEED: `http://127.0.0.1:${port}/update.json`
  }
})
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => {
  errors.push(error.message)
  console.log('[pageerror]', error.message)
})

await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForSelector('.modal-update', { timeout: 20_000 })

const accent = await page.evaluate(() =>
  getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
)
const runBackground = await page.evaluate(
  () => getComputedStyle(document.querySelector('.run-button')).backgroundImage
)
console.log('accent:', accent)
console.log('run button uses accent:', runBackground.includes('rgb(30, 144, 255)'))
console.log('update title:', await page.locator('.modal-update .modal-title-group h2').innerText())
console.log(
  'update subtitle:',
  await page.locator('.modal-update .modal-title-group p').innerText()
)
console.log('update buttons:', await page.locator('.update-prompt-actions button').allInnerTexts())
console.log('update notes:', (await page.locator('.update-notes').innerText()).split('\n')[0])
await page.screenshot({ path: 'screenshots/update-prompt.png' })

await page.getByRole('button', { name: 'Remind me later' }).click()
await page.waitForTimeout(350)
console.log(
  'remind stored:',
  await page.evaluate(() => {
    const value = Number(localStorage.getItem('jssandbox:updateRemindAfter') || 0)
    return value > Date.now()
  })
)

await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(1_500)
console.log('prompt after remind:', await page.locator('.modal-update').count())

await page.evaluate(() => {
  localStorage.removeItem('jssandbox:updateRemindAfter')
  localStorage.removeItem('jssandbox:updateNotifiedVersion')
})
await page.reload()
await page.waitForSelector('.modal-update', { timeout: 20_000 })
await page.getByRole('button', { name: 'Skip this version' }).click({ force: true })
await page.waitForTimeout(350)
console.log(
  'skipped version:',
  await page.evaluate(() => localStorage.getItem('jssandbox:updateSkippedVersion'))
)

await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(1_500)
console.log('prompt after skip:', await page.locator('.modal-update').count())

await page.locator('button[title="Main menu"]').click()
await page.locator('.menu-root-row', { hasText: 'Help' }).hover()
await page
  .locator('.menu-row')
  .filter({ hasText: /^Check for Updates/ })
  .click()
await page.waitForSelector('.modal-update', { timeout: 20_000 })
console.log('manual prompt after skip:', await page.locator('.modal-update').count())
await page.locator('.modal-update .modal-head .icon-button').click()
await page.waitForTimeout(300)

const notificationResult = await page.evaluate(() =>
  window.jssandbox.notifyUpdate({
    version: '9.9.9',
    notes: 'Notification smoke test',
    url: 'https://example.com/'
  })
)
console.log('native notification accepted:', notificationResult)

await page.locator('.brand-home').click()
await page.waitForSelector('.modal-about', { timeout: 10_000 })
console.log('about version:', await page.locator('.about-version').innerText())
console.log('about tabs:', await page.locator('.about-tab').allInnerTexts())
const aboutPhoto = await page.evaluate(() => {
  const image = document.querySelector('.about-made-photo')
  return image ? { width: image.naturalWidth, complete: image.complete } : null
})
console.log('about photo:', aboutPhoto)
await page.getByRole('tab', { name: 'Developer & hire' }).click()
await page.waitForTimeout(300)
console.log('developer name:', await page.locator('.developer-head h3').innerText())
console.log('availability:', await page.locator('.availability-chip').innerText())
console.log('stats:', await page.locator('.developer-stats > div').allInnerTexts())
const devPhoto = await page.evaluate(() => {
  const image = document.querySelector('.developer-photo')
  return image ? { width: image.naturalWidth, complete: image.complete } : null
})
console.log('developer photo:', devPhoto)
await page.screenshot({ path: 'screenshots/about-developer.png' })
await page.getByRole('tab', { name: 'References' }).click()
await page.waitForTimeout(250)
console.log('references:', await page.locator('.reference-card footer strong').allInnerTexts())
await page.screenshot({ path: 'screenshots/about-references.png' })
await page.locator('.modal-about .modal-head .icon-button').click()

console.log('errors:', errors)
await app.close()
updateFeed.close()
