import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.locator('button[title="Settings"]').click()
await page.waitForSelector('.modal-settings')
await page.getByRole('button', { name: /Appearance/ }).click()
await page.getByRole('button', { name: /Daylight/ }).click()
await page.waitForTimeout(400)

const styles = await page.evaluate(() => {
  const root = document.documentElement
  const label = document.querySelector('.toggle-label')
  const toggle = document.querySelector('.toggle')
  const app = document.querySelector('.app')
  const modal = document.querySelector('.modal')
  return {
    theme: root.dataset.theme,
    textVar: getComputedStyle(root).getPropertyValue('--text').trim(),
    labelColor: label ? getComputedStyle(label).color : null,
    toggleClass: toggle?.className,
    toggleBg: toggle ? getComputedStyle(toggle).backgroundColor : null,
    appBg: app ? getComputedStyle(app).backgroundColor : null,
    modalBg: modal ? getComputedStyle(modal).backgroundColor : null,
    bodyColor: getComputedStyle(document.body).color
  }
})
console.log(styles)
await page.locator('.modal-settings .modal-head .icon-button').click()
await page.waitForTimeout(500)
await page.screenshot({ path: 'screenshots/light-app.png' })
await app.close()
