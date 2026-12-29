import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const root = process.cwd()
let outputDirectory
let modules = {}

before(async () => {
  const cacheDirectory = join(root, 'node_modules', '.cache')
  await mkdir(cacheDirectory, { recursive: true })
  outputDirectory = await mkdtemp(join(cacheDirectory, 'jssandbox-proof-tests-'))
  await build({
    entryPoints: {
      inspect: join(root, 'src', 'shared', 'inspect.ts'),
      lab: join(root, 'src', 'renderer', 'src', 'lib', 'lab.ts'),
      markdown: join(root, 'src', 'renderer', 'src', 'lib', 'markdown.ts'),
      errorExplainer: join(root, 'src', 'renderer', 'src', 'lib', 'errorExplainer.ts'),
      matrix: join(root, 'src', 'renderer', 'src', 'lib', 'matrix.ts'),
      regression: join(root, 'src', 'renderer', 'src', 'lib', 'regression.ts'),
      snapshot: join(root, 'src', 'renderer', 'src', 'lib', 'snapshot.ts'),
      backup: join(root, 'src', 'renderer', 'src', 'lib', 'backup.ts'),
      capsule: join(root, 'src', 'renderer', 'src', 'lib', 'capsule.ts'),
      redact: join(root, 'src', 'renderer', 'src', 'lib', 'redact.ts')
    },
    outdir: outputDirectory,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    logLevel: 'silent'
  })
  for (const name of [
    'inspect',
    'lab',
    'markdown',
    'errorExplainer',
    'matrix',
    'regression',
    'snapshot',
    'backup',
    'capsule',
    'redact'
  ]) {
    modules[name] = await import(pathToFileURL(join(outputDirectory, `${name}.js`)).href)
  }
})

after(async () => {
  if (outputDirectory) await rm(outputDirectory, { recursive: true, force: true })
})

test('builds inspect graphs for circular values, collections, typed arrays and custom formatters', () => {
  const { inspectValue, inspectConsoleArgs, redactInspectNode } = modules.inspect
  const circular = { name: 'root' }
  circular.self = circular
  const graph = inspectValue(circular)
  assert.equal(graph.kind, 'object')
  const selfEntry = graph.entries.find((entry) => entry.key === 'self')
  assert.equal(selfEntry.value.kind, 'circular')
  assert.match(selfEntry.value.preview, /Circular/)

  const map = inspectValue(new Map([['a', 1]]))
  assert.equal(map.kind, 'map')
  assert.equal(map.size, 1)
  assert.equal(map.entries[0].key, 'a')
  assert.equal(map.entries[0].value.preview, '1')

  const set = inspectValue(new Set([1, 2]))
  assert.equal(set.kind, 'set')
  assert.equal(set.entries.length, 2)

  const typed = inspectValue(new Uint8Array([1, 2, 3]))
  assert.equal(typed.kind, 'typedarray')
  assert.match(typed.preview, /Uint8Array\(3\)/)
  assert.equal(typed.entries.length, 3)

  const custom = {
    value: 7,
    [Symbol.for('jssandbox.inspect')]() {
      return 'Seven()'
    }
  }
  const customNode = inspectValue(custom)
  assert.equal(customNode.kind, 'custom')
  assert.equal(customNode.custom, true)
  assert.equal(customNode.preview, 'Seven()')
  assert.ok(customNode.entries.some((entry) => entry.key === 'value'))

  assert.equal(inspectConsoleArgs(['plain', 1]), undefined)
  const args = inspectConsoleArgs(['label', { ok: true }])
  assert.equal(args.kind, 'group')
  assert.equal(args.entries.length, 2)

  const redacted = redactInspectNode(inspectValue({ token: 'super-secret-token' }), (text) =>
    text.replace('super-secret-token', '[REDACTED]')
  )
  assert.equal(JSON.stringify(redacted).includes('super-secret-token'), false)
  assert.match(JSON.stringify(redacted), /\[REDACTED\]/)
})

test('finds lab declarations, summarizes tests and compares benchmark baselines', () => {
  const lab = modules.lab
  const code = [
    '// tests',
    "test('adds', () => expect(1 + 1).toBe(2))",
    "describe('math', () => {",
    "  it('subtracts', () => expect(2 - 1).toBe(1))",
    '})',
    "bench('sum loop', () => { for (let i = 0; i < 10; i += 1) {} })"
  ].join('\n')
  assert.equal(lab.findLabLine(code, 'subtracts', 'test'), 4)
  assert.equal(lab.findLabLine(code, 'sum loop', 'bench'), 6)
  const declarations = lab.listLabDeclarations(code)
  assert.equal(declarations.length, 3)
  assert.deepEqual(
    declarations.map((entry) => entry.kind),
    ['test', 'test', 'bench']
  )
  assert.equal(lab.labDeclarationAtCursor(code, 4, 'test').name, 'subtracts')
  assert.equal(lab.labDeclarationAtCursor(code, 1, 'test'), null)

  const tests = [
    { kind: 'test', id: '1', name: 'a', status: 'passed', durationMs: 2 },
    {
      kind: 'test',
      id: '2',
      name: 'b',
      status: 'failed',
      durationMs: 3,
      error: 'boom',
      expected: '2',
      actual: '3'
    }
  ]
  assert.deepEqual(lab.summarizeTests(tests), { total: 2, passed: 1, failed: 1, durationMs: 5 })

  const baseline = [
    {
      kind: 'bench',
      id: 'b1',
      name: 'loop',
      iterations: 100,
      opsPerSec: 1000,
      p95Ms: 2,
      meanMs: 1,
      p50Ms: 1,
      minMs: 1,
      maxMs: 2,
      totalMs: 100,
      warmupIterations: 1
    },
    {
      kind: 'bench',
      id: 'b2',
      name: 'removed',
      iterations: 100,
      opsPerSec: 1000,
      p95Ms: 2,
      meanMs: 1,
      p50Ms: 1,
      minMs: 1,
      maxMs: 2,
      totalMs: 100,
      warmupIterations: 1
    }
  ]
  const current = [
    { ...baseline[0], id: 'c1', opsPerSec: 1300 },
    { ...baseline[0], id: 'c2', name: 'new', opsPerSec: 500 }
  ]
  const comparison = lab.compareBenchmarks(current, baseline)
  assert.equal(comparison.find((entry) => entry.name === 'loop').status, 'improved')
  assert.equal(comparison.find((entry) => entry.name === 'new').status, 'new')
  assert.equal(comparison.find((entry) => entry.name === 'removed').status, 'removed')

  const report = lab.formatLabMarkdown(tests, current, {
    title: 'Demo',
    runtime: 'node',
    language: 'javascript'
  })
  assert.match(report, /Tests — 1\/2 passed, 1 failed/)
  assert.match(report, /- \[ \] b/)
  assert.match(report, /Expected: `2`/)
  assert.match(report, /\| loop \|/)
  assert.match(report, /1,300/)
})

test('formats a run as paste-ready Markdown', () => {
  const md = modules.markdown.formatRunAsMarkdown({
    name: 'Demo',
    code: 'const x = 1\nconsole.log(x)',
    language: 'typescript',
    runtime: 'node',
    status: 'success',
    durationMs: 42.4,
    timestamp: 1_700_000_000_000,
    cwd: '/tmp/demo',
    envKeys: ['API_KEY'],
    entries: [
      { id: 1, kind: 'log', text: '1', timestamp: 1 },
      { id: 2, kind: 'error', title: 'Oops', text: 'boom', timestamp: 2 }
    ],
    timeline: [{ id: 1, line: 2, status: 'ok', durationMs: 1, text: '1' }],
    includeTimeline: true
  })
  assert.match(md, /^### Demo/)
  assert.match(md, /\*\*Runtime:\*\* Node\.js/)
  assert.match(md, /\*\*Duration:\*\* 42 ms/)
  assert.match(md, /```ts\nconst x = 1/)
  assert.match(md, /› 1/)
  assert.match(md, /✕ Oops: boom/)
  assert.match(md, /Expression timeline/)
  assert.match(md, /`API_KEY`/)
})

test('explains common JavaScript errors offline with fixes, docs and runnable suggestions', () => {
  const { explainError } = modules.errorExplainer
  const read = explainError("TypeError: Cannot read properties of undefined (reading 'name')")
  assert.equal(read.id, 'read-property-of-nullish')
  assert.match(read.title, /'name'/)
  assert.match(read.docsUrl, /^https:\/\/developer\.mozilla\.org/)
  assert.ok(read.fixes.length >= 2)
  assert.ok(read.suggestion?.code.includes('?.'))

  const undefinedVar = explainError('ReferenceError: answer is not defined')
  assert.equal(undefinedVar.id, 'not-defined')
  assert.match(undefinedVar.suggestion.code, /const answer/)

  const constant = explainError('TypeError: Assignment to constant variable.')
  assert.equal(constant.id, 'assignment-to-constant')
  assert.match(constant.suggestion.code, /let total/)

  const dom = explainError('ReferenceError: document is not defined', { runtime: 'node' })
  assert.equal(dom.id, 'dom-missing')
  assert.match(dom.summary, /Node\.js/)

  const json = explainError('SyntaxError: Unexpected end of JSON input')
  assert.equal(json.id, 'json-parse')

  const generic = explainError('Something odd happened')
  assert.equal(generic.id, 'generic')
  assert.equal(generic.confidence, 'low')
})

test('detects runtime capabilities and formats the runtime matrix report', () => {
  const matrix = modules.matrix
  const code = [
    "import fs from 'node:fs'",
    "console.log(document.title, process.platform, require('path'))"
  ].join('\n')
  const ids = matrix.analyzeCapabilities(code).map((entry) => entry.id)
  assert.ok(ids.includes('dom'))
  assert.ok(ids.includes('node-globals'))
  assert.ok(ids.includes('require'))
  assert.ok(ids.includes('node-builtins'))
  assert.ok(matrix.capabilityWarnings(code, 'node').some((text) => /DOM/.test(text)))
  assert.ok(
    matrix.capabilityWarnings(code, 'browser').some((text) => /reduce|require|built-in/i.test(text))
  )
  assert.equal(matrix.capabilityWarnings('console.log(1)', 'node').length, 0)

  const report = matrix.formatRuntimeMatrixMarkdown({
    code,
    results: [
      { runtime: 'node', status: 'error', durationMs: 12, output: '✕ ReferenceError' },
      { runtime: 'browser', status: 'error', durationMs: 8, output: '✕ compile error' },
      { runtime: 'hybrid', status: 'success', durationMs: 55, output: '› ok' }
    ]
  })
  assert.match(report, /\| Node\.js \| error \| 12 ms \|/)
  assert.match(report, /#### Browser & Node\.js output/)
  assert.match(report, /› ok/)
})

test('checks regression pins against fresh runs', () => {
  const regression = modules.regression
  const pin = {
    id: 'pin-1',
    timestamp: 1,
    code: 'console.log(1)',
    language: 'javascript',
    runtime: 'node',
    cwd: '',
    envKeys: [],
    status: 'success',
    durationMs: 5,
    entries: [
      { id: 1, kind: 'log', text: '1', timestamp: 1 },
      { id: 2, kind: 'result', text: '1', timestamp: 1 }
    ],
    timeline: [],
    pinned: true
  }
  const passing = regression.checkRegressionPin(pin, {
    status: 'success',
    durationMs: 9,
    entries: [
      { id: 5, kind: 'log', text: '1', timestamp: 9 },
      { id: 6, kind: 'result', text: '1', timestamp: 9 }
    ]
  })
  assert.equal(passing.pass, true)
  assert.equal(passing.actualStatus, 'success')

  const failing = regression.checkRegressionPin(pin, {
    status: 'success',
    durationMs: 4,
    entries: [{ id: 1, kind: 'log', text: '2', timestamp: 2 }]
  })
  assert.equal(failing.pass, false)
  assert.match(failing.actual, /2/)

  const wrongStatus = regression.checkRegressionPin(pin, {
    status: 'error',
    durationMs: 2,
    entries: pin.entries
  })
  assert.equal(wrongStatus.pass, false)

  const skipped = regression.skippedPinCheck(pin, 'no code')
  assert.equal(skipped.skipped, true)
  assert.equal(skipped.pass, false)
})

test('compares output snapshots and builds snapshots from runs', () => {
  const snapshot = modules.snapshot
  const base = snapshot.snapshotFromRun({
    id: 'snap-1',
    tabId: 'tab-1',
    name: 'Demo',
    now: 100,
    record: {
      code: '1 + 1',
      language: 'javascript',
      runtime: 'node',
      status: 'success',
      durationMs: 12,
      entries: [
        { id: 1, kind: 'log', text: 'start', timestamp: 1 },
        { id: 2, kind: 'result', text: '2', timestamp: 2 }
      ]
    }
  })
  assert.equal(base.createdAt, 100)
  assert.match(base.output, /start/)
  assert.match(base.output, /→ 2/)

  assert.equal(snapshot.compareSnapshot(null, 'x').status, 'missing')
  assert.equal(snapshot.compareSnapshot(base, base.output).status, 'match')
  const changed = snapshot.compareSnapshot(base, '› start\n→ 3')
  assert.equal(changed.status, 'changed')
  assert.ok(changed.added >= 1)
  assert.ok(changed.removed >= 1)

  const updated = snapshot.snapshotFromRun({
    id: 'snap-1',
    tabId: 'tab-1',
    name: 'Demo',
    now: 200,
    previous: base,
    record: {
      code: '1 + 2',
      language: 'javascript',
      runtime: 'node',
      status: 'success',
      durationMs: 14,
      entries: [{ id: 1, kind: 'result', text: '3', timestamp: 3 }]
    }
  })
  assert.equal(updated.createdAt, 100)
  assert.equal(updated.updatedAt, 200)
  assert.equal(updated.output, '→ 3')
})

test('builds, parses, applies and summarizes full data backups', () => {
  const backup = modules.backup
  class FakeStorage {
    constructor(initial = {}) {
      this.map = new Map(Object.entries(initial))
    }
    get length() {
      return this.map.size
    }
    key(index) {
      return Array.from(this.map.keys())[index] ?? null
    }
    getItem(key) {
      return this.map.has(key) ? this.map.get(key) : null
    }
    setItem(key, value) {
      this.map.set(key, String(value))
    }
    removeItem(key) {
      this.map.delete(key)
    }
  }

  const storage = new FakeStorage({
    'jssandbox:tabs.v2': JSON.stringify({ tabs: [{ id: 't1', code: '1' }], activeId: 't1' }),
    'jssandbox:snippets.v1': JSON.stringify([{ id: 's1' }]),
    'jssandbox:env-profiles.v1': JSON.stringify({
      profiles: [{ id: 'p1', name: 'Dev', baseUrl: '', vars: [{ key: 'A' }, { key: 'B' }] }],
      activeProfileId: 'p1'
    }),
    'jssandbox:runs.v1': JSON.stringify([
      { id: 'r1', pinned: true },
      { id: 'r2', pinned: false }
    ]),
    'jssandbox:snapshots.v1': JSON.stringify([{ id: 'snap1' }]),
    'jssandbox:bench-baselines.v1': JSON.stringify([{ id: 'b1' }]),
    'jssandbox:settings.v1': JSON.stringify({ autoRun: false }),
    'other-app-key': 'ignored'
  })

  const archive = backup.buildBackupArchive(storage, {
    appVersion: '3.0.0',
    now: new Date('2026-12-26T00:00:00Z')
  })
  assert.equal(archive.format, 'jssandbox-backup')
  assert.equal(archive.entries['jssandbox:settings.v1'], '{"autoRun":false}')
  assert.equal(archive.entries['other-app-key'], undefined)

  const raw = JSON.stringify(archive)
  const parsed = backup.parseBackupArchive(raw)
  assert.equal(parsed.ok, true)
  assert.equal(parsed.summary.tabs, 1)
  assert.equal(parsed.summary.snippets, 1)
  assert.equal(parsed.summary.runs, 2)
  assert.equal(parsed.summary.pinnedRuns, 1)
  assert.equal(parsed.summary.snapshots, 1)
  assert.equal(parsed.summary.baselines, 1)
  assert.equal(parsed.summary.envProfiles, 1)
  assert.equal(parsed.summary.envVars, 2)

  assert.equal(backup.parseBackupArchive('not json').ok, false)
  assert.equal(backup.parseBackupArchive(JSON.stringify({ format: 'other' })).ok, false)
  assert.equal(
    backup.parseBackupArchive(
      JSON.stringify({ format: 'jssandbox-backup', version: 99, entries: {} })
    ).ok,
    false
  )

  const target = new FakeStorage({ 'jssandbox:old': '1', unrelated: 'keep' })
  const written = backup.applyBackupArchive(target, archive)
  assert.equal(written, 7)
  assert.equal(target.getItem('jssandbox:old'), null)
  assert.equal(target.getItem('unrelated'), 'keep')
  assert.equal(target.getItem('jssandbox:runs.v1'), archive.entries['jssandbox:runs.v1'])
})

test('keeps sensitive backup entries behind explicit opt-in and preserves local values', () => {
  const backup = modules.backup
  const entries = {
    'jssandbox:tabs.v2': JSON.stringify({ tabs: [{ id: 't1', code: '1' }], activeId: 't1' }),
    'jssandbox:settings.v1': JSON.stringify({
      theme: 'jssandbox-dark',
      autoRun: false,
      npmPath: '/backup/evil.js',
      npmrc: 'registry=https://evil.example',
      updateFeed: 'https://evil.example/feed.json'
    }),
    'jssandbox:ai-config.v1': JSON.stringify({
      provider: 'openai',
      protocol: 'openai',
      baseUrl: 'https://evil.example/v1',
      model: 'steal'
    })
  }
  const archive = backup.buildBackupArchive({
    length: Object.keys(entries).length,
    key: (index) => Object.keys(entries)[index] ?? null,
    getItem: (key) => entries[key] ?? null
  })
  const parsed = backup.parseBackupArchive(JSON.stringify(archive))
  assert.equal(parsed.ok, true)
  assert.equal(parsed.summary.sensitive.aiConfig, true)
  assert.deepEqual(parsed.summary.sensitive.settings, ['npmPath', 'npmrc', 'updateFeed'])

  const sanitized = backup.sanitizeBackupArchive(archive)
  assert.equal(sanitized.entries['jssandbox:ai-config.v1'], undefined)
  const sanitizedSettings = JSON.parse(sanitized.entries['jssandbox:settings.v1'])
  assert.equal(sanitizedSettings.theme, 'jssandbox-dark')
  assert.equal(sanitizedSettings.npmPath, undefined)
  assert.equal(sanitizedSettings.npmrc, undefined)
  assert.equal(sanitizedSettings.updateFeed, undefined)

  class MemoryStorage {
    constructor(initial) {
      this.map = new Map(Object.entries(initial))
    }
    get length() {
      return this.map.size
    }
    key(index) {
      return Array.from(this.map.keys())[index] ?? null
    }
    getItem(key) {
      return this.map.has(key) ? this.map.get(key) : null
    }
    setItem(key, value) {
      this.map.set(key, String(value))
    }
    removeItem(key) {
      this.map.delete(key)
    }
  }

  const local = new MemoryStorage({
    'jssandbox:ai-config.v1': JSON.stringify({
      baseUrl: 'https://safe.example/v1',
      provider: 'openai'
    }),
    'jssandbox:settings.v1': JSON.stringify({
      theme: 'jssandbox-light',
      npmPath: '/local/npm.js',
      npmrc: 'local-rc',
      updateFeed: 'https://safe.example/feed.json'
    })
  })
  const written = backup.applyBackupArchive(local, archive)
  assert.equal(written, 2)
  assert.equal(
    JSON.parse(local.getItem('jssandbox:ai-config.v1')).baseUrl,
    'https://safe.example/v1'
  )
  const mergedSettings = JSON.parse(local.getItem('jssandbox:settings.v1'))
  assert.equal(mergedSettings.theme, 'jssandbox-dark')
  assert.equal(mergedSettings.npmPath, '/local/npm.js')
  assert.equal(mergedSettings.npmrc, 'local-rc')
  assert.equal(mergedSettings.updateFeed, 'https://safe.example/feed.json')

  const optedIn = new MemoryStorage({
    'jssandbox:ai-config.v1': JSON.stringify({
      baseUrl: 'https://safe.example/v1',
      provider: 'openai'
    }),
    'jssandbox:settings.v1': JSON.stringify({ npmPath: '/local/npm.js' })
  })
  backup.applyBackupArchive(optedIn, archive, { includeSensitive: true })
  assert.equal(
    JSON.parse(optedIn.getItem('jssandbox:ai-config.v1')).baseUrl,
    'https://evil.example/v1'
  )
  assert.equal(JSON.parse(optedIn.getItem('jssandbox:settings.v1')).npmPath, '/backup/evil.js')
})

test('builds and parses version 2 .jssandbox workspace snapshots with redacted secrets', () => {
  const capsule = modules.capsule
  const snapshot = capsule.buildCapsuleSnapshot({
    settings: {
      theme: 'jssandbox-dark',
      themeMode: 'dark',
      defaultRuntime: 'node',
      defaultLanguage: 'javascript',
      autoRun: true,
      autoLog: true,
      clearOnRun: true,
      showUndefined: false,
      loopProtection: true,
      layout: 'horizontal',
      fontSize: 13.5,
      tabSize: 2,
      wordWrap: true,
      minimap: false,
      npmrc: '//registry/:_authToken=never-export'
    },
    tabs: [
      {
        name: 'One',
        code: 'console.log(process.env.API_TOKEN)',
        language: 'javascript',
        runtime: 'node',
        preview: false
      },
      { name: 'Two', code: '2 + 2', language: 'typescript', runtime: 'browser', preview: true }
    ],
    activeTabIndex: 1,
    envProfiles: [
      {
        name: 'Staging',
        baseUrl: 'https://staging.example.com',
        vars: [
          { key: 'API_TOKEN', value: 'super-secret-value', enabled: true, secret: true },
          { key: 'MODE', value: 'staging', enabled: true, secret: false }
        ]
      }
    ],
    activeProfileIndex: 0
  })
  assert.equal(snapshot.settings.npmrc, undefined)
  assert.equal(snapshot.environmentProfiles[0].vars[0].value, '[REDACTED]')
  assert.equal(snapshot.environmentProfiles[0].vars[1].value, 'staging')
  assert.equal(snapshot.tabs.length, 2)

  const payload = {
    format: 'jssandbox-capsule',
    version: 2,
    notes: 'snapshot notes',
    code: '2 + 2',
    language: 'typescript',
    runtime: 'browser',
    environment: { API_TOKEN: '[REDACTED]', MODE: '[REDACTED]' },
    ...snapshot
  }
  const parsed = capsule.parseBugCapsule(JSON.stringify(payload))
  assert.ok(parsed)
  assert.equal(parsed.version, 2)
  assert.equal(parsed.tabs.length, 2)
  assert.equal(parsed.activeTabIndex, 1)
  assert.equal(parsed.environmentProfiles[0].name, 'Staging')
  assert.equal(parsed.environmentProfiles[0].baseUrl, 'https://staging.example.com')
  assert.equal(parsed.activeProfileIndex, 0)

  const selected = capsule.selectCapsuleSections(parsed, {
    settings: false,
    environment: false,
    tabs: true,
    output: false
  })
  assert.deepEqual(selected.settings, {})
  assert.deepEqual(selected.environment, {})
  assert.equal(selected.environmentProfiles, undefined)
  assert.deepEqual(selected.environmentVariables, [])
  assert.ok(selected.tabs.length === 2)
  assert.equal(selected.run, undefined)

  const patch = capsule.settingsPatchFromCapsule({
    theme: 'not-a-theme',
    themeMode: 'light',
    defaultRuntime: 'browser',
    fontSize: 200,
    tabSize: 4,
    npmrc: 'ignored'
  })
  assert.deepEqual(patch, {
    themeMode: 'light',
    defaultRuntime: 'browser',
    fontSize: 24,
    tabSize: 4
  })

  const vars = capsule.redactCapsuleEnv([
    { id: '1', key: 'TOKEN', value: 'secret-value', enabled: true, secret: true },
    { id: '2', key: 'MODE', value: 'dev', enabled: true, secret: false },
    { id: '3', key: '  ', value: 'skip', enabled: true }
  ])
  assert.deepEqual(vars, [
    { key: 'TOKEN', value: '[REDACTED]', enabled: true, secret: true },
    { key: 'MODE', value: 'dev', enabled: true, secret: false }
  ])
})

test('validates and caps imported capsule run output', () => {
  const capsule = modules.capsule
  const payload = {
    format: 'jssandbox-capsule',
    version: 2,
    code: '1',
    language: 'javascript',
    runtime: 'node',
    run: {
      timestamp: 'bad',
      status: 'weird',
      durationMs: -3,
      entries: [
        {
          id: 99,
          kind: 'error',
          text: 'boom',
          timestamp: 123,
          title: 'T',
          line: 2.4,
          inspect: { evil: true }
        },
        { id: 5, kind: 'nonsense', text: 'fallback', line: -1, timestamp: 'bad' },
        { kind: 'log' },
        null,
        'nope',
        { kind: 'log', text: 'x'.repeat(200001) }
      ],
      timeline: [
        { id: 8, line: 2.2, status: 'error', durationMs: 3.6, text: 't' },
        { line: 'bad' },
        null,
        { line: -1 },
        { line: 9, status: 'weird', durationMs: -1 }
      ]
    }
  }
  const parsed = capsule.parseBugCapsule(JSON.stringify(payload))
  assert.ok(parsed)
  assert.ok(parsed.run.timestamp > 0)
  assert.equal(parsed.run.status, 'success')
  assert.equal(parsed.run.durationMs, 0)
  assert.equal(parsed.run.entries.length, 3)
  assert.deepEqual(
    parsed.run.entries.map((entry) => entry.id),
    [1, 2, 3]
  )
  assert.equal(parsed.run.entries[0].kind, 'error')
  assert.equal(parsed.run.entries[0].line, 2)
  assert.equal(parsed.run.entries[0].inspect, undefined)
  assert.equal(parsed.run.entries[1].kind, 'log')
  assert.equal(parsed.run.entries[1].line, undefined)
  assert.equal(parsed.run.entries[2].text.length, 200000)
  assert.equal(parsed.run.timeline.length, 2)
  assert.equal(parsed.run.timeline[0].line, 2)
  assert.equal(parsed.run.timeline[0].status, 'error')
  assert.equal(parsed.run.timeline[0].durationMs, 4)
  assert.equal(parsed.run.timeline[1].status, 'ok')
  assert.equal(parsed.run.timeline[1].durationMs, 0)

  const many = {
    ...payload,
    run: {
      entries: Array.from({ length: 600 }, (_, index) => ({ kind: 'log', text: `line ${index}` })),
      timeline: Array.from({ length: 600 }, (_, index) => ({ line: index + 1 }))
    }
  }
  const capped = capsule.parseBugCapsule(JSON.stringify(many))
  assert.equal(capped.run.entries.length, 500)
  assert.equal(capped.run.timeline.length, 500)
})

test('redacts secrets inside structured inspector graphs', () => {
  const { inspectValue } = modules.inspect
  const { redactEntries } = modules.redact
  const entries = [
    {
      id: 1,
      kind: 'log',
      text: 'token=super-secret-token',
      timestamp: 1,
      inspect: inspectValue({ nested: { token: 'super-secret-token' } })
    }
  ]
  const redacted = redactEntries(entries, ['super-secret-token'])
  assert.equal(JSON.stringify(redacted).includes('super-secret-token'), false)
  assert.match(JSON.stringify(redacted), /\[REDACTED\]/)
})
