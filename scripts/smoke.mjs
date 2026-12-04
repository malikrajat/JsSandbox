import { _electron as electron } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const root = process.cwd()
const screenshots = join(root, 'screenshots')
await mkdir(screenshots, { recursive: true })

const app = await electron.launch({
  args: ['.'],
  cwd: root,
  timeout: 30_000,
  env: { ...process.env, JSSANDBOX_DEBUG: '1', JSSANDBOX_TIMEOUT_MS: '5000' }
})

const electronProcess = app.process()
electronProcess.stdout?.on('data', (chunk) => process.stdout.write(`[main] ${chunk}`))
electronProcess.stderr?.on('data', (chunk) => process.stdout.write(`[main:err] ${chunk}`))

const page = await app.firstWindow()
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') {
    console.log(`[renderer:${message.type()}] ${message.text()}`)
  }
})
page.on('pageerror', (error) => {
  console.log(`[pageerror] ${error.stack ?? error.message}`)
})

async function setCode(text) {
  await page.evaluate((value) => {
    const api = window.__jssandboxMonaco
    const editor = api.editor.getEditors()[0]
    const model = editor?.getModel()
    if (!model) throw new Error('Editor model is not ready')
    model.setValue(value)
  }, text)
}

async function output(label) {
  await page.waitForTimeout(3_500)
  console.log(`\n--- ${label} ---`)
  console.log(await page.locator('.console-body').innerText())
  console.log(
    'status:',
    (await page.locator('.statusbar').innerText()).replace(/\n/g, ' | ')
  )
}

await page.waitForLoadState('domcontentloaded')
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(4_000)

console.log('--- console after startup ---')
console.log(await page.locator('.console-body').innerText())
console.log('--- status ---')
console.log(await page.locator('.statusbar').innerText())
await page.screenshot({ path: join(screenshots, 'initial.png') })

await page.locator('.switch').click()
await page.waitForTimeout(300)

await setCode("console.log('hello from smoke')\n2 + 3")
await page.locator('.run-button').click()
await output('console.log + result')
await page.screenshot({ path: join(screenshots, 'console-log.png') })

await setCode("setTimeout(() => console.log('logged later'), 400)\n'started'")
await page.locator('.run-button').click()
await page.waitForTimeout(3_000)
console.log('\n--- async timer output ---')
console.log(await page.locator('.console-body').innerText())

await setCode("await new Promise((resolve) => setTimeout(resolve, 250))\n'awaited top level'")
await page.locator('.run-button').click()
await page.waitForTimeout(3_000)
console.log('\n--- top-level await ---')
console.log(await page.locator('.console-body').innerText())

await setCode("import pc from 'picocolors'\npc.green('npm package works')")
await page.locator('.run-button').click()
await page.waitForTimeout(3_500)
console.log('\n--- npm package import ---')
console.log(await page.locator('.console-body').innerText())

await setCode('const n: number = 21\nn * 2')
await page.selectOption('.language-select', 'typescript')
await page.waitForTimeout(500)
await page.locator('.run-button').click()
await page.waitForTimeout(3_500)
console.log('\n--- typescript ---')
console.log(await page.locator('.console-body').innerText())
await page.screenshot({ path: join(screenshots, 'typescript.png') })

await setCode("console.log('before error')\nthrow new Error('boom')")
await page.locator('.run-button').click()
await page.waitForTimeout(3_500)
console.log('\n--- runtime error ---')
console.log(await page.locator('.console-body').innerText())
await page.screenshot({ path: join(screenshots, 'runtime-error.png') })

await app.close()
