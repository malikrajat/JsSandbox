import { _electron as electron } from 'playwright-core'

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.selectOption('.runtime-select', 'hybrid')
await page.selectOption('.language-select', 'typescript')
await page.waitForTimeout(500)

await page.evaluate(() => {
  window.__jssandboxMonaco.editor
    .getEditors()[0]
    .getModel()
    .setValue(`/* Welcome to JsSandbox */
const helloWorld = () => 'Hello, World!';

helloWorld();

Math.pow(5, 5);

await Promise.resolve('Top-level await');

[1, 2, 3, 4].map((num) => num * 2);

console.log(window.abc);

const a: number = 2;
a = 3;
`)
})
await page.waitForTimeout(4_500)
console.log('state:', await page.locator('.state').innerText())
console.log('entries:', await page.locator('.entry').allInnerTexts())
console.log('markers:', await page.evaluate(() => window.__jssandboxMonaco.editor.getModelMarkers({}).map((m) => ({ message: m.message, line: m.startLineNumber }))))
console.log('errors:', errors)
await page.screenshot({ path: 'screenshots/reference-execution.png' })
await app.close()
