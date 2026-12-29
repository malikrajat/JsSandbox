import assert from 'node:assert/strict'
import { join } from 'node:path'
import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({
  executablePath: join(process.cwd(), 'src-tauri', 'target', 'debug', 'jssandbox.exe'),
  timeout: 30_000
})
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))

await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
const localStorageSnapshot = await page.evaluate(() =>
  Object.fromEntries(Object.entries(localStorage))
)
await page.evaluate(() => localStorage.clear())
await page.evaluate(() => {
  localStorage.setItem(
    'jssandbox:settings.v1',
    JSON.stringify({ autoRun: false, autoUpdates: false })
  )
  localStorage.setItem(
    'jssandbox:env.v1',
    JSON.stringify([
      { id: 'env-1', key: 'API_TOKEN', value: 'super-secret-value', enabled: true, secret: true }
    ])
  )
})
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })

const dismissModals = async () => {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const backdrop = page.locator('.modal-backdrop').first()
    if (!(await backdrop.count()) || !(await backdrop.isVisible().catch(() => false))) return
    if (await page.locator('.modal-update').count()) {
      await page.getByRole('button', { name: 'Remind me later' }).click()
    } else {
      await page.locator('.modal-backdrop .modal-head .icon-button').first().click()
    }
    await page.waitForTimeout(200)
  }
}
await dismissModals()

const setCode = async (code) => {
  await page.evaluate((value) => {
    window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
  }, code)
}

await setCode(
  "console.log('dup')\nconsole.log('dup')\nconsole.log('token=' + process.env.API_TOKEN)\n2 + 3"
)
await page.locator('.run-button').click()
await page.waitForTimeout(3_500)
const consoleText = await page.locator('.console-body').innerText()
assert.match(consoleText, /token=\[REDACTED\]/)
assert.equal(consoleText.includes('super-secret-value'), false)
assert.match(consoleText, /5/)

const storedRuns = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('jssandbox:runs.v1') || '[]')
)
assert.ok(storedRuns.length >= 1, 'a run should be recorded')
assert.equal(JSON.stringify(storedRuns).includes('super-secret-value'), false)

// Crash recovery: wait for the debounced snapshot, reload, and expect output restored.
await page.waitForTimeout(350)
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(800)
await dismissModals()
assert.match(await page.locator('.console-body').innerText(), /token=\[REDACTED\]/)
assert.match(
  await page.evaluate(() => window.__jssandboxMonaco.editor.getEditors()[0].getModel().getValue()),
  /token=/
)

// Expression timeline view.
await page.locator('.console-tab', { hasText: 'Timeline' }).click()
await page.waitForSelector('.timeline-table')
assert.ok((await page.locator('.timeline-row').count()) >= 2)
await page.locator('.console-tab', { hasText: 'Console' }).click()

// Run history panel, restore, pin, and diff.
await page.locator('button[aria-label="Run history"]').click()
await page.waitForSelector('.modal-runs')
await page.locator('.run-row').first().click()
assert.match(await page.locator('.runs-code').first().innerText(), /token=/)
await setCode('// changed before restore\n1')
await page.getByRole('button', { name: 'Restore code' }).click()
assert.match(
  await page.evaluate(() => window.__jssandboxMonaco.editor.getEditors()[0].getModel().getValue()),
  /token=/
)
await page.getByRole('button', { name: 'Pin', exact: true }).click()
const pinnedRuns = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('jssandbox:runs.v1') || '[]')
)
assert.ok(
  pinnedRuns.some((run) => run.pinned === true),
  'pin should persist'
)
await page.getByRole('tab', { name: 'Run diff' }).click()
assert.ok((await page.locator('.diff-column').count()) >= 2)
await page.locator('.modal-runs .modal-head .icon-button').click()

// Console search filter.
await page.locator('.console-search-input').fill('no-such-output-zzz')
assert.ok(await page.locator('.console-no-matches').isVisible())
await page.locator('.console-search-input').fill('')

// Console regex filter, grouping and clearing one repeated group.
await page.locator('button[title="Treat filter as a regular expression"]').click()
await page.locator('.console-search-input').fill('token=.*REDACTED')
assert.match(await page.locator('.console-body').innerText(), /token=\[REDACTED\]/)
assert.equal((await page.locator('.console-body').innerText()).includes('dup'), false)
await page.locator('button[title="Treat filter as a regular expression"]').click()
await page.locator('.console-search-input').fill('')
await page.getByRole('button', { name: 'Group', exact: true }).click()
assert.ok(await page.locator('.entry-repeat').first().isVisible())
await page.locator('button[title="Clear this group"]').first().click()
assert.equal((await page.locator('.console-body').innerText()).includes('dup'), false)

// Bug capsule preview with redaction.
await page.keyboard.press('Control+Shift+P')
await page.waitForSelector('.palette')
await page.locator('.palette-input').fill('export bug capsule')
await page.locator('.palette-row', { hasText: 'Export bug capsule' }).click()
await page.waitForSelector('.modal-capsule')
const capsulePreview = await page.locator('.capsule-preview').inputValue()
assert.match(capsulePreview, /"format": "jssandbox-capsule"/)
assert.match(capsulePreview, /"API_TOKEN": "\[REDACTED\]"/)
assert.equal(capsulePreview.includes('super-secret-value'), false)
await page.locator('.modal-capsule .modal-head .icon-button').click()

// Quick open lists tabs and snippets.
await page.keyboard.press('Control+P')
await page.waitForSelector('.palette')
await page.locator('.palette-input').fill('Snippet')
assert.ok((await page.locator('.palette-row').count()) >= 1)
await page.keyboard.press('Escape')

// Gutter logpoint click toggles a magic comment on the clicked line.
await setCode('const value = 1\nvalue + 2')
await page.waitForTimeout(300)
const glyphPoint = await page.evaluate(() => {
  const editor = window.__jssandboxMonaco.editor.getEditors()[0]
  const dom = editor.getDomNode()
  const margin = dom.querySelector('.margin')?.getBoundingClientRect()
  const rect = dom.getBoundingClientRect()
  const position = editor.getScrolledVisiblePosition({ lineNumber: 2, column: 1 })
  return {
    x: (margin ? margin.left : rect.left) + 4,
    y: rect.top + position.top + position.height / 2
  }
})
await page.mouse.click(glyphPoint.x, glyphPoint.y)
await page.waitForTimeout(350)
assert.match(
  await page.evaluate(() => window.__jssandboxMonaco.editor.getEditors()[0].getModel().getValue()),
  /\/\/\?/
)

// Restore the profile's pre-check local storage before closing the app.
await page.evaluate((entries) => {
  localStorage.clear()
  for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value)
}, localStorageSnapshot)
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(400)

console.log('Phase 7 P0 roadmap checks passed')
if (errors.length > 0) {
  console.log('page errors:', errors)
}
await app.close()
