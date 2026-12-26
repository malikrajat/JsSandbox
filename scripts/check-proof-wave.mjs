import assert from 'node:assert/strict'
import { join } from 'node:path'
import { launchApp } from './tauri-harness.mjs'

const app = await launchApp({
  executablePath: join(process.cwd(), 'src-tauri', 'target', 'debug', 'jssandbox.exe'),
  timeout: 30_000
})
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (error) => {
  if (!/reading 'plugins'/.test(error.message)) errors.push(error.message)
})

await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
const localStorageSnapshot = await page.evaluate(() =>
  Object.fromEntries(Object.entries(localStorage))
)
await page.evaluate(() => {
  localStorage.clear()
  localStorage.setItem(
    'jssandbox:settings.v1',
    JSON.stringify({ autoRun: false, autoUpdates: false })
  )
})
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(500)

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
  await page.waitForTimeout(120)
}
const getCode = () =>
  page.evaluate(() => window.__jssandboxMonaco.editor.getEditors()[0].getModel().getValue())
const runAndWait = async (ms = 2200) => {
  await page.locator('.run-button').click()
  await page.waitForTimeout(ms)
}
const openPalette = async (query) => {
  await page.keyboard.press('Control+Shift+P')
  await page.waitForSelector('.palette')
  await page.locator('.palette-input').fill(query)
  await page.waitForTimeout(120)
}
const closeModal = async (selector) => {
  await page.locator(`${selector} .modal-head .icon-button`).first().click()
  await page.waitForTimeout(200)
}

// ------------------------------------------------------------------ Lab: tests + benchmarks (Node)
const labCode = [
  "test('adds numbers', () => {",
  '  expect(1 + 1).toBe(2)',
  '})',
  "test('fails intentionally', () => {",
  '  expect(2 + 2).toBe(5)',
  '})',
  "bench('sum loop', () => {",
  '  let total = 0',
  '  for (let i = 0; i < 200; i += 1) total += i',
  '  return total',
  '}, { warmup: 5, time: 30 })'
].join('\n')
await setCode(labCode)
await page.locator('.console-tab', { hasText: 'Tests' }).click()
await page.getByRole('button', { name: 'Run all tests' }).click()
await page.waitForSelector('.lab-test-row.is-failed', { timeout: 10_000 })
assert.equal(await page.locator('.lab-test-row').count(), 2)
assert.equal(await page.locator('.lab-test-row.is-passed').count(), 1)
assert.equal(await page.locator('.lab-test-row.is-failed').count(), 1)
const failedTestText = await page.locator('.lab-test-row.is-failed').innerText()
assert.match(failedTestText, /Expected 4 to be 5/)
assert.match(failedTestText, /EXPECTED[\s\S]*5[\s\S]*ACTUAL[\s\S]*4/)
assert.ok((await page.locator('.jssandbox-glyph-test-pass').count()) >= 1, 'pass gutter marker')
assert.ok((await page.locator('.jssandbox-glyph-test-fail').count()) >= 1, 'fail gutter marker')
assert.match(await page.locator('.console-tab', { hasText: 'Tests' }).innerText(), /Tests \(2\)/)

// Run current test: cursor on line 1 should run only the first test.
await page.evaluate(() => {
  const editor = window.__jssandboxMonaco.editor.getEditors()[0]
  editor.setPosition({ lineNumber: 1, column: 1 })
  editor.focus()
})
await page.waitForTimeout(250)
await page.getByRole('button', { name: /Run current \(L1\)/ }).click()
await page.waitForFunction(
  () => document.querySelectorAll('.lab-test-row').length === 1,
  null,
  { timeout: 10_000 }
)
assert.match(await page.locator('.lab-test-row').innerText(), /adds numbers/)

// Benchmarks + baselines.
await page.locator('.console-tab', { hasText: 'Bench' }).click()
await page.getByRole('button', { name: 'Run benchmarks' }).click()
await page.waitForSelector('.bench-table tbody tr', { timeout: 10_000 })
assert.match(await page.locator('.bench-table tbody tr').innerText(), /sum loop/)
assert.match(await page.locator('.bench-table tbody tr').innerText(), /k|,/)
await page.locator('.bench-baseline-label').fill('v1 before refactor')
await page.getByRole('button', { name: 'Save baseline' }).click()
await page.waitForSelector('.bench-baseline-meta')
const baselines = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('jssandbox:bench-baselines.v1') || '[]')
)
assert.equal(baselines.length, 1)
assert.equal(baselines[0].label, 'v1 before refactor')
assert.equal(baselines[0].results.length, 1)
await page.getByRole('button', { name: 'Run benchmarks' }).click()
await page.waitForTimeout(1800)
assert.ok((await page.locator('.bench-delta').count()) >= 1, 'baseline delta shown')

// Browser runtime lab harness.
await page.selectOption('.runtime-select', 'browser')
await page.waitForTimeout(300)
await setCode(
  "test('browser dom works', () => {\n  expect(typeof document).toBe('object')\n})\ntest('browser fails', () => {\n  expect(1).toBe(2)\n})"
)
await page.locator('.console-tab', { hasText: 'Tests' }).click()
await page.getByRole('button', { name: 'Run all tests' }).click()
await page.waitForSelector('.lab-test-row.is-failed', { timeout: 10_000 })
assert.equal(await page.locator('.lab-test-row').count(), 2)
assert.match(await page.locator('.lab-test-row.is-failed').innerText(), /Expected 1 to be 2/)
await page.selectOption('.runtime-select', 'node')
await page.waitForTimeout(300)
await page.locator('.console-tab', { hasText: 'Console' }).click()
await page.waitForTimeout(150)

// ------------------------------------------------------------------ Snapshots
await setCode("console.log('snap-a')\n1 + 1")
await runAndWait()
assert.match(await page.locator('.console-body').innerText(), /snap-a/)
await page.locator('.snapshot-chip').click()
await page.waitForSelector('.modal-snapshots')
await page.getByRole('button', { name: 'Save output snapshot' }).click()
await page.waitForSelector('.snapshot-status.is-match')
assert.match(await page.locator('.snapshot-status').innerText(), /Output matches/)
await closeModal('.modal-snapshots')

await setCode("console.log('snap-b')\n1 + 1")
await runAndWait()
assert.match(await page.locator('.snapshot-chip').innerText(), /Snapshot changed/)
await page.locator('.snapshot-chip').click()
await page.waitForSelector('.modal-snapshots')
assert.match(await page.locator('.snapshot-status').innerText(), /Output changed/)
assert.ok((await page.locator('.snapshot-diff-col').count()) === 2)
assert.match(await page.locator('.snapshot-diff').innerText(), /snap-a/)
assert.match(await page.locator('.snapshot-diff').innerText(), /snap-b/)
await page.getByRole('button', { name: 'Update snapshot' }).click()
await page.waitForSelector('.snapshot-status.is-match')
const snapshots = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('jssandbox:snapshots.v1') || '[]')
)
assert.equal(snapshots.length, 1)
assert.match(snapshots[0].output, /snap-b/)
await closeModal('.modal-snapshots')

// ------------------------------------------------------------------ Error explainer
await setCode('const user = undefined\nconsole.log(user.name)')
await runAndWait()
await page.getByRole('button', { name: 'Explain this error' }).click()
await page.waitForSelector('.error-explainer')
const explainerText = await page.locator('.error-explainer').innerText()
assert.match(explainerText, /Cannot read/)
assert.match(explainerText, /Why this happens/i)
assert.match(explainerText, /Try this/i)
assert.match(explainerText, /MDN/i)
await page.getByRole('button', { name: 'Try in new tab' }).click()
await page.waitForTimeout(500)
assert.match(await getCode(), /\?\./)
assert.ok((await page.locator('.tab').count()) >= 2)
await page.locator('.tab').first().click()
await page.waitForTimeout(300)

// ------------------------------------------------------------------ Value inspector 2.0
await setCode(
  [
    "const obj = { name: 'Ada', nested: { count: 2 } }",
    'obj.self = obj',
    "console.log(obj, new Map([['k', 1]]), new Set([1, 2]), new Uint8Array([1, 2]))"
  ].join('\n')
)
await runAndWait()
await page.waitForSelector('.entry-log .value-inspector')
const inspector = page.locator('.entry-log .value-inspector').first()
const inspectorText = await inspector.innerText()
assert.match(inspectorText, /Map\(1\)/)
assert.match(inspectorText, /Set\(2\)/)
assert.match(inspectorText, /Uint8Array\(2\)/)
await inspector.getByRole('button', { name: 'Expand arg 0' }).click()
await inspector.locator('.inspect-kind-circular').first().waitFor()
assert.match(await inspector.locator('.inspect-kind-circular').first().innerText(), /Circular/)
await inspector.getByRole('button', { name: 'Expand arg 1' }).click()
await page.waitForTimeout(150)
assert.match(await inspector.innerText(), /k: 1/)

// ------------------------------------------------------------------ Runtime matrix
await setCode("console.log('dom=' + typeof document)\nconsole.log('node=' + typeof process)")
await openPalette('runtime matrix')
await page.locator('.palette-row', { hasText: 'Run runtime matrix' }).click()
await page.waitForSelector('.modal-matrix')
await page.waitForFunction(
  () =>
    document.querySelectorAll(
      '.matrix-card .matrix-status.is-success, .matrix-card .matrix-status.is-error'
    ).length === 3,
  null,
  { timeout: 30_000 }
)
const matrixText = await page.locator('.modal-matrix .modal-body').innerText()
assert.match(matrixText, /dom=undefined/)
assert.match(matrixText, /dom=object/)
assert.match(matrixText, /node=object/)
assert.ok((await page.locator('.matrix-warning').count()) >= 1)
assert.ok((await page.locator('.matrix-diff .diff-column').count()) >= 2)
const matrixRuns = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('jssandbox:runs.v1') || '[]')
)
for (const runtime of ['node', 'browser', 'hybrid']) {
  assert.ok(
    matrixRuns.some((run) => run.runtime === runtime && run.code.includes('dom=')),
    `matrix run recorded for ${runtime}`
  )
}
await closeModal('.modal-matrix')

// ------------------------------------------------------------------ Regression pins
await setCode("console.log('pin-ok')")
await runAndWait()
await page.locator('button[aria-label="Run history"]').click()
await page.waitForSelector('.modal-runs')
await page.locator('.run-row').first().click()
await page.getByRole('button', { name: 'Pin', exact: true }).click()
await page.getByRole('tab', { name: /Regression pins/ }).click()
await page.waitForSelector('.pins-view')
await closeModal('.modal-runs')
await setCode("console.log('changed-after-pin')")
await page.locator('button[aria-label="Run history"]').click()
await page.waitForSelector('.modal-runs')
await page.getByRole('tab', { name: /Regression pins/ }).click()
await page.getByRole('button', { name: 'Re-check all pins' }).click()
await page.waitForSelector('.pin-result-badge.is-pass', { timeout: 15_000 })
assert.match(await page.locator('.pin-result-badge.is-pass').innerText(), /Pass/)
assert.match(await page.locator('.pin-card').innerText(), /pin-ok/)
await closeModal('.modal-runs')

// ------------------------------------------------------------------ Environment profiles
await page.locator('button[aria-label="Settings"]').click()
await page.waitForSelector('.modal-settings')
await page.getByRole('button', { name: /Environment/ }).click()
await page.waitForSelector('.env-profile-bar')
await page.locator('.env-profile-url input').fill('https://dev.example.com')
await page.getByRole('button', { name: 'Add profile' }).click()
await page.waitForTimeout(150)
await page.locator('.env-profile-name input').fill('Staging')
await page.locator('.env-profile-url input').fill('https://staging.example.com')
await page.getByRole('button', { name: 'Add variable' }).click()
await page.locator('.env-fields input').nth(0).fill('MODE')
await page.locator('.env-fields input').nth(1).fill('staging')
await page.waitForTimeout(200)
const profilesStored = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('jssandbox:env-profiles.v1') || '{}')
)
assert.equal(profilesStored.profiles.length, 2)
assert.equal(profilesStored.profiles[1].name, 'Staging')
await closeModal('.modal-settings')

await setCode("console.log(process.env.API_BASE_URL, process.env.MODE)")
await runAndWait()
let consoleText = await page.locator('.console-body').innerText()
assert.match(consoleText, /https:\/\/staging\.example\.com/)
assert.match(consoleText, /staging/)
const profileSelect = page.locator('.env-profile-chip select')
const profileIds = await profileSelect.locator('option').evaluateAll((options) =>
  options.map((option) => option.value)
)
await profileSelect.selectOption(profileIds[0])
await page.waitForTimeout(200)
await runAndWait()
consoleText = await page.locator('.console-body').innerText()
assert.match(consoleText, /https:\/\/dev\.example\.com/)
assert.match(consoleText, /undefined/)

// ------------------------------------------------------------------ Copy run as Markdown
await page.evaluate(() => {
  window.__copied = ''
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text) => {
        window.__copied = text
      }
    }
  })
})
await page.locator('.console-copy-md').click()
await page.waitForTimeout(200)
const copiedMarkdown = await page.evaluate(() => window.__copied)
assert.match(copiedMarkdown, /^### /)
assert.match(copiedMarkdown, /#### Code/)
assert.match(copiedMarkdown, /#### Output/)
assert.match(copiedMarkdown, /\*\*Runtime:\*\* Node\.js/)
assert.match(copiedMarkdown, /\*\*Duration:\*\*/)
assert.match(copiedMarkdown, /https:\/\/dev\.example\.com/)

// ------------------------------------------------------------------ Shareable .jssandbox snapshot preview
await openPalette('export workspace')
await page.locator('.palette-row', { hasText: 'Export workspace .jssandbox snapshot' }).click()
await page.waitForSelector('.modal-capsule')
const previewValue = await page.locator('.capsule-preview').inputValue()
const preview = JSON.parse(previewValue)
assert.equal(preview.format, 'jssandbox-capsule')
assert.equal(preview.version, 2)
assert.ok(preview.tabs.length >= 2, 'workspace snapshot includes tabs')
assert.equal(preview.environmentProfiles.length, 2)
assert.equal(preview.environmentProfiles[1].vars[0].value, 'staging')
assert.equal(preview.environment.API_BASE_URL, '[REDACTED]')
assert.ok(preview.settings.theme, 'settings subset included')
await page.locator('.capsule-option input').nth(1).uncheck()
await page.waitForTimeout(150)
const strippedPreview = JSON.parse(await page.locator('.capsule-preview').inputValue())
assert.equal(strippedPreview.environmentProfiles, undefined)
assert.deepEqual(strippedPreview.environment, {})
await page.locator('.capsule-option input').nth(1).check()
await page.waitForTimeout(150)

// Save the snapshot through a stubbed file dialog, then import a modified copy.
await page.evaluate(() => {
  window.__savedFile = null
  window.jssandbox.saveFile = async (request) => {
    window.__savedFile = request
    return { path: 'C:\\tmp\\proof-snapshot.jssandbox', name: 'proof-snapshot.jssandbox' }
  }
})
await page.getByRole('button', { name: 'Save .jssandbox' }).click()
await page.waitForTimeout(400)
const savedSnapshot = await page.evaluate(() => window.__savedFile)
assert.ok(savedSnapshot, 'snapshot save invoked')
const exportedSnapshot = JSON.parse(savedSnapshot.content)
assert.equal(exportedSnapshot.format, 'jssandbox-capsule')
assert.equal(exportedSnapshot.version, 2)
assert.ok(exportedSnapshot.tabs.length >= 2)

const importedSnapshot = {
  ...exportedSnapshot,
  notes: 'Imported workspace snapshot',
  code: "console.log(process.env.API_BASE_URL, process.env.MODE)",
  language: 'typescript',
  runtime: 'node',
  tabs: [
    {
      name: 'Imported A',
      code: "console.log('A')",
      language: 'javascript',
      runtime: 'node',
      preview: false
    },
    {
      name: 'Imported B',
      code: "console.log(process.env.API_BASE_URL, process.env.MODE)",
      language: 'typescript',
      runtime: 'node',
      preview: false
    }
  ],
  activeTabIndex: 1,
  settings: {
    ...exportedSnapshot.settings,
    fontSize: 17,
    wordWrap: false,
    theme: 'jssandbox-dark',
    themeMode: 'dark'
  },
  environmentProfiles: [
    {
      name: 'Imported',
      baseUrl: 'https://imported.example.com',
      vars: [
        { key: 'MODE', value: 'imported', enabled: true, secret: false },
        { key: 'SECRET', value: '[REDACTED]', enabled: true, secret: true }
      ]
    }
  ],
  activeProfileIndex: 0,
  environmentVariables: [
    { key: 'MODE', value: 'imported', enabled: true, secret: false },
    { key: 'SECRET', value: '[REDACTED]', enabled: true, secret: true }
  ],
  run: undefined
}
await page.evaluate((snapshot) => {
  window.jssandbox.openFile = async () => ({
    path: 'C:\\tmp\\imported.jssandbox',
    name: 'imported.jssandbox',
    content: JSON.stringify(snapshot)
  })
}, importedSnapshot)
await openPalette('import bug capsule')
await page.locator('.palette-row', { hasText: 'Import bug capsule or snapshot' }).click()
await page.waitForSelector('.modal-capsule')
assert.match(await page.locator('.modal-capsule .modal-body').innerText(), /2 workspace tabs/)
assert.match(await page.locator('.modal-capsule .modal-body').innerText(), /Restore preview/i)
await page.getByRole('button', { name: 'Restore snapshot', exact: true }).click()
await page.waitForTimeout(600)
assert.equal(await page.locator('.modal-capsule').count(), 0)
const importedTabNames = await page.locator('.tab-name').allInnerTexts()
assert.deepEqual(importedTabNames, ['Imported A', 'Imported B'])
assert.equal(await page.locator('.tab[data-active="true"] .tab-name').innerText(), 'Imported B')
assert.match(await getCode(), /API_BASE_URL/)
const restoredSettings = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('jssandbox:settings.v1') || '{}')
)
assert.equal(restoredSettings.fontSize, 17)
assert.equal(restoredSettings.wordWrap, false)
const restoredProfiles = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('jssandbox:env-profiles.v1') || '{}')
)
assert.equal(restoredProfiles.profiles.length, 1)
assert.equal(restoredProfiles.profiles[0].name, 'Imported')
assert.equal(restoredProfiles.profiles[0].baseUrl, 'https://imported.example.com')
assert.equal(restoredProfiles.profiles[0].vars[0].value, 'imported')
assert.equal(restoredProfiles.profiles[0].vars[1].value, '')
assert.equal(restoredProfiles.profiles[0].vars[1].enabled, false)
await runAndWait()
const importedOutput = await page.locator('.console-body').innerText()
assert.match(importedOutput, /https:\/\/imported\.example\.com/)
assert.match(importedOutput, /imported/)

// ------------------------------------------------------------------ Accessibility: modal focus trap + tabs
await page.locator('button[aria-label="Settings"]').focus()
await page.keyboard.press('Enter')
await page.waitForSelector('.modal-settings')
assert.ok(
  await page.evaluate(() => !!document.activeElement?.closest('.modal')),
  'focus moves inside modal'
)
for (let index = 0; index < 25; index += 1) {
  await page.keyboard.press('Tab')
  assert.ok(
    await page.evaluate(() => !!document.activeElement?.closest('.modal')),
    'Tab stays inside modal'
  )
}
await page.keyboard.press('Escape')
await page.waitForTimeout(250)
assert.equal(await page.locator('.modal-settings').count(), 0)
assert.equal(
  await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
  'Settings',
  'focus returns to trigger'
)

// Tab strip roving focus + arrow navigation.
await page.locator('.tab-add').click()
await page.waitForTimeout(250)
assert.ok((await page.locator('.tab').count()) >= 2)
const activeBefore = await page.locator('.tab[data-active="true"] .tab-name').innerText()
await page.locator('.tab[data-active="true"]').focus()
await page.keyboard.press('ArrowLeft')
await page.waitForTimeout(250)
const activeAfter = await page.locator('.tab[data-active="true"] .tab-name').innerText()
assert.notEqual(activeBefore, activeAfter)
assert.equal(
  await page.evaluate(() => document.activeElement?.getAttribute('role')),
  'tab',
  'focus follows roving tab'
)
const outline = await page.evaluate(() => {
  const style = getComputedStyle(document.activeElement)
  return { style: style.outlineStyle, width: style.outlineWidth }
})
assert.notEqual(outline.style, 'none', 'visible focus outline on tabs')

// ------------------------------------------------------------------ Data backup UI
await page.locator('button[aria-label="Settings"]').click()
await page.waitForSelector('.modal-settings')
await page.getByRole('button', { name: /Data/ }).click()
await page.waitForSelector('.data-backup-grid')
assert.equal(await page.getByRole('button', { name: /Export backup/ }).count(), 1)
assert.equal(await page.getByRole('button', { name: /Import backup/ }).count(), 1)
await page.evaluate(() => {
  window.__backupFile = null
  window.jssandbox.saveFile = async (request) => {
    window.__backupFile = request
    return { path: 'C:\\tmp\\proof-backup.json', name: 'proof-backup.json' }
  }
})
await page.getByRole('button', { name: /Export backup/ }).click()
await page.waitForTimeout(400)
const backupFile = await page.evaluate(() => window.__backupFile)
assert.ok(backupFile, 'backup save invoked')
const backupArchive = JSON.parse(backupFile.content)
assert.equal(backupArchive.format, 'jssandbox-backup')
assert.equal(backupArchive.version, 1)
for (const key of [
  'jssandbox:tabs.v2',
  'jssandbox:settings.v1',
  'jssandbox:env-profiles.v1',
  'jssandbox:runs.v1',
  'jssandbox:snapshots.v1',
  'jssandbox:bench-baselines.v1'
]) {
  assert.ok(typeof backupArchive.entries[key] === 'string', `backup includes ${key}`)
}

// Import the archive through stubbed file/confirm dialogs and verify the reload.
const importArchive = JSON.parse(backupFile.content)
importArchive.entries['jssandbox:settings.v1'] = JSON.stringify({
  ...JSON.parse(importArchive.entries['jssandbox:settings.v1']),
  fontSize: 19
})
importArchive.entries['jssandbox:snippets.v1'] = JSON.stringify([
  {
    id: 'imported-snippet',
    name: 'Imported backup snippet',
    code: '1 + 1',
    language: 'javascript',
    runtime: 'node',
    createdAt: 1,
    updatedAt: 1
  }
])
await page.evaluate((archive) => {
  window.jssandbox.openFile = async () => ({
    path: 'C:\\tmp\\proof-backup.json',
    name: 'proof-backup.json',
    content: JSON.stringify(archive)
  })
}, importArchive)
await page.getByRole('button', { name: /Import backup/ }).click()
await page.waitForSelector('.modal-backup')
const backupDialogText = await page.locator('.modal-backup .modal-body').innerText()
assert.match(backupDialogText, /Archive contents/i)
assert.match(backupDialogText, /\d+ tabs?/)
assert.match(backupDialogText, /settings/)
await page.getByRole('button', { name: /Replace local data/ }).click()
await page.waitForTimeout(1800)
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(600)
await dismissModals()
const importedSettings = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('jssandbox:settings.v1') || '{}')
)
assert.equal(importedSettings.fontSize, 19)
const importedSnippets = await page.evaluate(() =>
  JSON.parse(localStorage.getItem('jssandbox:snippets.v1') || '[]')
)
assert.equal(importedSnippets[0].name, 'Imported backup snippet')

// Restore the profile's pre-check local storage before closing the app.
await page.evaluate((entries) => {
  localStorage.clear()
  for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value)
}, localStorageSnapshot)
await page.reload()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.waitForTimeout(400)

console.log('Proof wave roadmap checks passed')
if (errors.length > 0) {
  console.log('page errors:', errors)
  process.exitCode = 1
}
await app.close()
