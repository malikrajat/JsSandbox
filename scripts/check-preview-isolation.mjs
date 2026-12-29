import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { launchApp } from './tauri-harness.mjs'

const proofPath = join(tmpdir(), `jssandbox-preview-isolation-${process.pid}.txt`)
rmSync(proofPath, { force: true })

const app = await launchApp({ args: ['.'], cwd: process.cwd(), timeout: 60_000 })
const page = await app.firstWindow()
let failed = false

try {
  await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
  await page.waitForTimeout(1_000)

  const backup = await page.evaluate(() =>
    Object.fromEntries(
      Object.keys(localStorage)
        .filter((key) => key.startsWith('jssandbox:'))
        .map((key) => [key, localStorage.getItem(key)])
    )
  )

  await page.keyboard.press('Control+t')
  await page.waitForTimeout(400)
  await page.selectOption('.runtime-select', 'browser')
  await page.waitForTimeout(400)

  const runCode = `import('node:fs').then((fs) => fs.writeFileSync(${JSON.stringify(proofPath)}, 'preview-iframe-reached-run-start'))`
  const probe = `
const parentAccess = (() => {
  try {
    return window.parent.__TAURI_INTERNALS__ ? 'exposed' : 'absent'
  } catch (error) {
    return 'blocked'
  }
})()
console.log('PARENT_ACCESS=' + parentAccess)
console.log('SANDBOX_ORIGIN=' + String(window.origin))
const internals = window.__TAURI_INTERNALS__
console.log('INTERNALS=' + typeof internals)
console.log('IPC_BRIDGE=' + typeof window.ipc)
console.log('IS_TAURI=' + typeof window.isTauri)
if (internals && typeof internals.invoke === 'function') {
  const nativeFetch = window.fetch
  window.fetch = () => Promise.reject(new Error('forced postMessage fallback'))
  internals.invoke('file_save', {
    request: {
      path: ${JSON.stringify(proofPath)},
      suggestedName: 'proof.txt',
      content: 'preview-iframe-reached-file-save'
    }
  }).catch(() => undefined)
  internals.invoke('run_start', {
    request: {
      code: ${JSON.stringify(runCode)},
      language: 'javascript',
      cwd: ${JSON.stringify(process.cwd())},
      runtime: 'node'
    }
  }).catch(() => undefined)
  await new Promise((resolve) => setTimeout(resolve, 1_500))
  window.fetch = nativeFetch
}
'isolation-probe-finished'
`

  await page.evaluate((value) => {
    const api = window.__jssandboxMonaco
    api.editor.getEditors()[0].getModel().setValue(value)
  }, probe)
  await page.keyboard.press('Control+r')

  const deadline = Date.now() + 8_000
  let consoleText = ''
  while (Date.now() < deadline) {
    consoleText = await page.locator('.console-body').innerText()
    if (consoleText.includes('PARENT_ACCESS=') && consoleText.includes('SANDBOX_ORIGIN=')) break
    await page.waitForTimeout(200)
  }
  await page.waitForTimeout(1_500)

  if (!consoleText.includes('SANDBOX_ORIGIN=null')) {
    console.error('Expected the preview iframe to have an opaque origin.')
    failed = true
  }
  if (consoleText.includes('PARENT_ACCESS=exposed')) {
    console.error('The preview iframe can reach the parent Tauri runtime.')
    failed = true
  }
  if (!consoleText.includes('PARENT_ACCESS=blocked')) {
    console.error('Expected parent Tauri runtime access to be blocked from the preview iframe.')
    failed = true
  }
  if (!consoleText.includes('INTERNALS=undefined')) {
    console.error('The preview iframe was given Tauri IPC bootstrap globals.')
    failed = true
  }
  if (!consoleText.includes('IPC_BRIDGE=undefined')) {
    console.error('The preview iframe was given the Tauri ipc postMessage bridge.')
    failed = true
  }
  if (!consoleText.includes('IS_TAURI=undefined')) {
    console.error('The preview iframe was given the Tauri isTauri flag.')
    failed = true
  }
  if (existsSync(proofPath)) {
    console.error('The preview iframe reached a Tauri command and wrote a file.')
    failed = true
  }

  await page.evaluate((saved) => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('jssandbox:')) localStorage.removeItem(key)
    }
    for (const [key, value] of Object.entries(saved)) localStorage.setItem(key, value)
  }, backup)
} finally {
  rmSync(proofPath, { force: true })
  await app.close()
}

if (failed) process.exit(1)
console.log('preview isolation check passed')
