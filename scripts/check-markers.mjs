import { _electron as electron } from 'playwright-core'

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })

async function setCode(text) {
  await page.evaluate((value) => {
    const api = window.__jssandboxMonaco
    api.editor.getEditors()[0].getModel().setValue(value)
  }, text)
}

async function runAndRead(label) {
  await page.locator('.run-button').click()
  await page.waitForTimeout(2_500)
  const markers = await page.evaluate(() =>
    window.__jssandboxMonaco.editor.getModelMarkers({ owner: 'jssandbox' })
  )
  console.log(`\n--- ${label} ---`)
  console.log(await page.locator('.console-body').innerText())
  console.log(
    'markers:',
    JSON.stringify(
      markers.map((marker) => ({
        message: marker.message,
        line: marker.startLineNumber,
        column: marker.startColumn
      }))
    )
  )
}

await page.locator('.switch').click()
await page.waitForTimeout(200)

await setCode("throw new Error('boom')")
await runAndRead('runtime marker')

await setCode('const x = (')
await runAndRead('compile marker')

await app.close()
