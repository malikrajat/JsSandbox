import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(500)

async function setCode(code) {
  await page.evaluate((value) => {
    window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
  }, code)
  await page.waitForTimeout(3_500)
}

const nodeCode = `console.log('before');
const answer = Math.pow(5, 5);
console.log(answer);
const a = 2;
a = 3;
console.log('after the error');
[1, 2, 3].map((n) => n * 2);
`
await setCode(nodeCode)
console.log('--- node ---')
console.log('state:', await page.locator('.state').innerText())
console.log('entries:', await page.locator('.entry').allInnerTexts())
console.log(
  'markers:',
  await page.evaluate(() =>
    window.__jssandboxMonaco.editor
      .getModelMarkers({})
      .map((m) => ({ message: m.message, line: m.startLineNumber }))
  )
)
await page.screenshot({ path: 'screenshots/execute-continues.png' })

await page.selectOption('.runtime-select', 'browser')
await page.waitForTimeout(500)
await setCode(`console.log('browser before')
null.foo
console.log('browser after')
2 + 2
`)
console.log('--- browser ---')
console.log('state:', await page.locator('.state').innerText())
console.log('entries:', await page.locator('.entry').allInnerTexts())
console.log('errors:', errors)
await page.screenshot({ path: 'screenshots/browser-continues.png' })
await app.close()
