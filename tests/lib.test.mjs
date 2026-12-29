import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const root = process.cwd()
let outputDirectory
let diff
let redact
let exportHtml
let capsule
let fuzzy

before(async () => {
  const cacheDirectory = join(root, 'node_modules', '.cache')
  await mkdir(cacheDirectory, { recursive: true })
  outputDirectory = await mkdtemp(join(cacheDirectory, 'jssandbox-lib-tests-'))
  await build({
    entryPoints: [
      join(root, 'src', 'renderer', 'src', 'lib', 'diff.ts'),
      join(root, 'src', 'renderer', 'src', 'lib', 'redact.ts'),
      join(root, 'src', 'renderer', 'src', 'lib', 'exportHtml.ts'),
      join(root, 'src', 'renderer', 'src', 'lib', 'capsule.ts'),
      join(root, 'src', 'renderer', 'src', 'lib', 'fuzzy.ts')
    ],
    outdir: outputDirectory,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    logLevel: 'silent'
  })
  diff = await import(pathToFileURL(join(outputDirectory, 'diff.js')).href)
  redact = await import(pathToFileURL(join(outputDirectory, 'redact.js')).href)
  exportHtml = await import(pathToFileURL(join(outputDirectory, 'exportHtml.js')).href)
  capsule = await import(pathToFileURL(join(outputDirectory, 'capsule.js')).href)
  fuzzy = await import(pathToFileURL(join(outputDirectory, 'fuzzy.js')).href)
})

after(async () => {
  if (outputDirectory) {
    await rm(outputDirectory, { recursive: true, force: true })
  }
})

test('computes line diff stats and applies selected hunks', () => {
  const oldCode = ['line 1', 'old 2', 'line 3', 'line 4', 'old 5', 'line 6'].join('\n')
  const newCode = ['line 1', 'new 2', 'line 3', 'line 4', 'new 5', 'line 6'].join('\n')

  const stats = diff.diffStats(oldCode, newCode)
  assert.deepEqual(stats, { added: 2, removed: 2, changed: 4 })

  const hunks = diff.diffHunks(oldCode, newCode, 0)
  assert.equal(hunks.length, 2)

  const firstOnly = diff.applyHunks(oldCode, newCode, [hunks[0].id], 0)
  assert.match(firstOnly, /new 2/)
  assert.match(firstOnly, /old 5/)
  assert.equal(firstOnly.includes('new 5'), false)

  const all = diff.applyHunks(
    oldCode,
    newCode,
    hunks.map((hunk) => hunk.id),
    0
  )
  assert.equal(all, newCode)
})

test('handles pure insertions and deletions in hunks', () => {
  const oldCode = 'a\nb\nc'
  const newCode = 'a\nnew\nb\nc'
  const hunks = diff.diffHunks(oldCode, newCode, 0)
  assert.equal(hunks.length, 1)
  assert.equal(diff.applyHunks(oldCode, newCode, [hunks[0].id], 0), newCode)

  const deleted = 'a\nc'
  const deleteHunks = diff.diffHunks(oldCode, deleted, 0)
  assert.equal(diff.applyHunks(oldCode, deleted, [deleteHunks[0].id], 0), deleted)
  assert.equal(diff.diffHunks('same\ntext', 'same\ntext', 3).length, 0)
})

test('redacts secret environment values from text and entries', () => {
  const envVars = [
    { id: '1', key: 'API_TOKEN', value: 'super-secret-token', enabled: true, secret: true },
    { id: '2', key: 'DISABLED', value: 'disabled-secret', enabled: false, secret: true },
    { id: '3', key: 'PLAIN', value: 'not-secret', enabled: true, secret: false }
  ]
  const secrets = redact.secretRedactionList(envVars)
  assert.deepEqual(secrets, ['super-secret-token'])
  assert.equal(redact.redactText('token=super-secret-token', secrets), 'token=[REDACTED]')
  assert.equal(redact.redactText('disabled-secret', secrets), 'disabled-secret')

  const entries = [
    {
      id: 1,
      kind: 'log',
      text: 'Using super-secret-token',
      title: 'super-secret-token warning',
      timestamp: 1
    }
  ]
  const redacted = redact.redactEntries(entries, secrets)
  assert.equal(redacted[0].text, 'Using [REDACTED]')
  assert.equal(redacted[0].title, '[REDACTED] warning')
  assert.equal(entries[0].text, 'Using super-secret-token')
})

test('builds a self-contained standalone HTML export', () => {
  const html = exportHtml.buildStandaloneHtml({
    title: 'Demo <export>',
    source: 'console.log("hi")',
    compiledCode: 'console.log("hi")'
  })
  assert.match(html, /^<!doctype html>/)
  assert.match(html, /Demo &lt;export&gt;/)
  assert.match(html, /sandbox="allow-scripts/)
  assert.match(html, /__JSSANDBOX_RESULT__/)
  assert.equal(html.includes('src="http'), false)
  assert.equal(html.includes('href="http'), false)
  assert.match(html, /console\.log\(\\"hi\\"\)/)
})

test('parses valid bug capsules and rejects malformed payloads', () => {
  const raw = JSON.stringify({
    format: 'jssandbox-capsule',
    version: 1,
    createdAt: '2026-12-26T00:00:00.000Z',
    notes: 'Repro notes',
    app: { version: '3.0.0', tauri: '2', node: '22', webview: '126', platform: 'win32' },
    code: 'console.log(1)',
    language: 'typescript',
    runtime: 'browser',
    cwd: '/tmp/demo',
    settings: { theme: 'jssandbox-dark' },
    environment: { API_TOKEN: '[REDACTED]' },
    run: {
      timestamp: 1,
      status: 'error',
      durationMs: 12,
      entries: [{ id: 1, kind: 'error', text: 'boom', timestamp: 1 }],
      timeline: [{ id: 1, line: 1, status: 'error', durationMs: 2, text: 'boom' }]
    }
  })
  const parsed = capsule.parseBugCapsule(raw)
  assert.ok(parsed)
  assert.equal(parsed.format, 'jssandbox-capsule')
  assert.equal(parsed.language, 'typescript')
  assert.equal(parsed.runtime, 'browser')
  assert.equal(parsed.environment.API_TOKEN, '[REDACTED]')
  assert.equal(parsed.run.status, 'error')
  assert.equal(parsed.run.timeline.length, 1)

  assert.equal(capsule.parseBugCapsule('not json'), null)
  assert.equal(capsule.parseBugCapsule(JSON.stringify({ format: 'other', code: 'x' })), null)
  assert.equal(
    capsule.parseBugCapsule(JSON.stringify({ format: 'jssandbox-capsule', code: '' })),
    null
  )

  const minimal = capsule.parseBugCapsule(
    JSON.stringify({ format: 'jssandbox-capsule', code: 'x', language: 'weird', runtime: 'weird' })
  )
  assert.equal(minimal.language, 'javascript')
  assert.equal(minimal.runtime, 'node')
  assert.equal(minimal.notes, '')
  assert.equal(minimal.run, undefined)
})

test('scores fuzzy command matches and rejects non-matches', () => {
  assert.ok(fuzzy.fuzzyScore('run', 'Open run history') > 0)
  assert.ok(fuzzy.fuzzyScore('rhist', 'Open run history') !== null)
  assert.equal(fuzzy.fuzzyScore('zzzz', 'Open run history'), null)
  assert.ok(
    fuzzy.fuzzyScore('run', 'Run snippet') > fuzzy.fuzzyScore('run', 'Run history panel toggle')
  )
})
