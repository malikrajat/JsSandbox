import { _electron as electron } from 'playwright-core'

const code = `const canvas = document.createElement('canvas')
canvas.width = 520
canvas.height = 250
canvas.style.width = '100%'
canvas.style.display = 'block'

const ctx = canvas.getContext('2d')
const paint = ctx.createLinearGradient(0, 0, 520, 250)
paint.addColorStop(0, '#1e90ff')
paint.addColorStop(1, '#bc8cff')
ctx.fillStyle = paint
ctx.fillRect(0, 0, 520, 250)

ctx.fillStyle = 'rgba(255,255,255,.95)'
ctx.font = '700 36px Segoe UI, sans-serif'
ctx.textAlign = 'center'
ctx.fillText('Live browser preview', 260, 112)

ctx.fillStyle = 'rgba(255,255,255,.72)'
ctx.font = '400 17px Segoe UI, sans-serif'
ctx.fillText('DOM · canvas · npm · React', 260, 150)

document.body.style.cssText = 'margin:0;background:#0e1319'
document.body.append(canvas)
console.log('Preview is live')
'canvas rendered'`

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(2_000)

await page.keyboard.press('Control+T')
await page.waitForTimeout(400)
await page.selectOption('.runtime-select', 'browser')
await page.waitForTimeout(500)
await page.evaluate((value) => {
  const api = window.__jssandboxMonaco
  api.editor.getEditors()[0].getModel().setValue(value)
}, code)
await page.waitForTimeout(5_000)

await page.locator('.tab.is-active .tab-name').dblclick()
await page.locator('.tab-rename').fill('Canvas demo')
await page.keyboard.press('Enter')
await page.waitForTimeout(600)

console.log('tabs:', await page.locator('.tab-name').allInnerTexts())
console.log('console:', (await page.locator('.console-body').innerText()).replace(/\n/g, ' | '))
console.log('status:', (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | '))
await page.screenshot({ path: 'docs/screenshot.png' })
await page.screenshot({ path: 'screenshots/final-hero.png' })
await app.close()
