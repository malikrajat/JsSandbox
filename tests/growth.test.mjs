import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const root = process.cwd()
let outputDirectory
const modules = {}

before(async () => {
  const cacheDirectory = join(root, 'node_modules', '.cache')
  await mkdir(cacheDirectory, { recursive: true })
  outputDirectory = await mkdtemp(join(cacheDirectory, 'jssandbox-growth-tests-'))
  await build({
    entryPoints: {
      privacy: join(root, 'src', 'renderer', 'src', 'lib', 'privacy.ts'),
      runContext: join(root, 'src', 'renderer', 'src', 'lib', 'runContext.ts'),
      files: join(root, 'src', 'renderer', 'src', 'lib', 'files.ts'),
      embed: join(root, 'src', 'renderer', 'src', 'lib', 'embed.ts'),
      tours: join(root, 'src', 'renderer', 'src', 'lib', 'tours.ts'),
      accessibility: join(root, 'src', 'renderer', 'src', 'lib', 'accessibility.ts'),
      offline: join(root, 'src', 'renderer', 'src', 'lib', 'offline.ts')
    },
    outdir: outputDirectory,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    logLevel: 'silent'
  })
  for (const name of [
    'privacy',
    'runContext',
    'files',
    'embed',
    'tours',
    'accessibility',
    'offline'
  ]) {
    modules[name] = await import(pathToFileURL(join(outputDirectory, `${name}.js`)).href)
  }
})

after(async () => {
  if (outputDirectory) await rm(outputDirectory, { recursive: true, force: true })
})

test('redacts secrets and AI payloads while summarizing findings', () => {
  const { redactSecrets, redactAiRequest, summarizeRedactions } = modules.privacy
  const envSecret = 'super-secret-env-value'
  const text = [
    `token=${envSecret}`,
    'key: sk-proj-abc1234567890abcdef1234567890',
    'Authorization: Bearer abcdef1234567890abcdef',
    "password = 'hunter2secret'",
    'deploy key ghp_1234567890abcdefghij1234567890abcdef'
  ].join('\n')
  const result = redactSecrets(text, [envSecret])
  assert.equal(result.text.includes(envSecret), false)
  assert.equal(result.text.includes('sk-proj-'), false)
  assert.equal(result.text.includes('hunter2secret'), false)
  assert.equal(result.text.includes('ghp_'), false)
  assert.match(result.text, /Bearer \[REDACTED\]/)
  assert.ok(result.total >= 5)
  const labels = result.findings.map((finding) => finding.label)
  assert.ok(labels.includes('Environment secret'))
  assert.ok(labels.includes('Provider API key'))
  assert.ok(labels.includes('Authorization header'))

  const envVars = [{ id: '1', key: 'TOKEN', value: envSecret, enabled: true, secret: true }]
  const request = {
    provider: 'openai',
    providerId: 'openai',
    baseUrl: 'https://api.example.com/v1',
    model: 'mock',
    apiKeyRequired: true,
    system: `System ${envSecret}`,
    messages: [
      { role: 'user', content: `Use ${envSecret}` },
      { role: 'assistant', content: 'ok' }
    ]
  }
  const redacted = redactAiRequest(request, [envSecret])
  assert.equal(redacted.total >= 2, true)
  assert.equal(JSON.stringify(redacted.request).includes(envSecret), false)
  assert.match(redacted.request.system, /\[REDACTED\]/)
  assert.match(redacted.request.messages[0].content, /\[REDACTED\]/)
  assert.equal(request.system.includes(envSecret), true, 'input request is not mutated')

  const combined = summarizeRedactions([redacted, result])
  assert.ok(combined.total >= redacted.total + result.total)
  assert.equal(envVars.length, 1)
})

test('formats run evidence and builds explain/fix prompts', () => {
  const { formatRunEvidence, buildExplainRunRequest, buildFixErrorRequest, firstRunError } =
    modules.runContext
  const input = {
    code: 'const user = undefined\nconsole.log(user.name)',
    language: 'javascript',
    runtime: 'node',
    status: 'error',
    durationMs: 12.4,
    cwd: '/tmp/demo',
    entries: [
      { id: 1, kind: 'log', text: 'starting', line: 1, timestamp: 1 },
      {
        id: 2,
        kind: 'error',
        title: 'Runtime error',
        text: 'TypeError: boom',
        line: 2,
        timestamp: 2
      }
    ],
    timeline: [{ id: 1, line: 2, status: 'error', durationMs: 3, text: 'TypeError: boom' }],
    marker: { line: 2, column: 13, message: 'Runtime error' },
    tests: [
      { kind: 'test', id: 't1', name: 'works', status: 'passed', durationMs: 1 },
      {
        kind: 'test',
        id: 't2',
        name: 'fails',
        status: 'failed',
        durationMs: 2,
        expected: '2',
        actual: '3'
      }
    ],
    benches: [
      {
        kind: 'bench',
        id: 'b1',
        name: 'loop',
        iterations: 100,
        warmupIterations: 10,
        totalMs: 10,
        opsPerSec: 1000,
        meanMs: 1,
        p50Ms: 1,
        p95Ms: 2,
        minMs: 0.5,
        maxMs: 3
      }
    ]
  }
  const evidence = formatRunEvidence(input)
  assert.match(evidence, /Status: error/)
  assert.match(evidence, /TypeError: boom/)
  assert.match(evidence, /L2 error 3 ms/)
  assert.match(evidence, /Marker: line 2/)
  assert.match(evidence, /fails - expected 2, actual 3/)
  assert.match(evidence, /loop: 1000 ops\/sec/)
  assert.equal(firstRunError(input.entries), 'Runtime error: TypeError: boom')
  assert.equal(firstRunError([input.entries[0]]), null)

  const explain = buildExplainRunRequest(input)
  assert.match(explain.prompt, /Explain what happened/)
  assert.match(explain.context, /Console output/)
  const fix = buildFixErrorRequest(input, 'TypeError: Cannot read properties of undefined')
  assert.match(fix.prompt, /Fix the error/)
  assert.match(fix.prompt, /fenced code block/)
  assert.match(fix.context, /Error to fix/)
  assert.match(fix.context, /Cannot read properties of undefined/)
})

test('tracks dirty file tabs and external change decisions', () => {
  const { isTabDirty, externalFileDecision } = modules.files
  assert.equal(isTabDirty({ code: 'a', filePath: undefined, savedCode: undefined }), false)
  assert.equal(isTabDirty({ code: 'a', filePath: '/tmp/a.js', savedCode: 'a' }), false)
  assert.equal(isTabDirty({ code: 'b', filePath: '/tmp/a.js', savedCode: 'a' }), true)

  assert.equal(externalFileDecision('same', 'same', 'same'), 'unchanged')
  assert.equal(externalFileDecision('local', 'saved', 'local'), 'sync')
  assert.equal(externalFileDecision('saved', 'saved', 'disk-new'), 'reload')
  assert.equal(externalFileDecision('saved', 'saved', 'saved'), 'unchanged')
  assert.equal(externalFileDecision('local-edit', 'saved', 'disk-new'), 'conflict')
  assert.equal(externalFileDecision('saved', undefined, 'disk-new'), 'reload')
})

test('builds an embeddable iframe snippet as a self-contained sandboxed document', () => {
  const { buildEmbedDocument, buildEmbedSnippet } = modules.embed
  const compiledCode = "console.log('embed hello')\ndocument.body.append('ok')"
  const embedTitle = 'Demo "embed"'
  const documentHtml = buildEmbedDocument({ title: embedTitle, compiledCode })
  assert.match(documentHtml, /^<!doctype html>/)
  assert.match(documentHtml, /__JSSANDBOX_RESULT__/)
  assert.match(documentHtml, /embed-console/)
  assert.match(documentHtml, /console\.log\('embed hello'\)/)
  assert.equal(documentHtml.includes('<script src='), false)

  const { snippet } = buildEmbedSnippet({ title: embedTitle, compiledCode, height: 420 })
  assert.match(snippet, /^<iframe /)
  assert.match(snippet, /title="Demo &quot;embed&quot;"/)
  assert.match(snippet, /height:420px/)
  assert.match(
    snippet,
    /sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"/
  )
  assert.equal(snippet.includes('allow-same-origin'), false)
  assert.match(snippet, /srcdoc="&lt;!doctype html&gt;/)
  assert.equal(snippet.includes('http://'), false)
  assert.equal(snippet.includes('https://'), false)

  const decoded = snippet
    .match(/srcdoc="([\s\S]*)"><\/iframe>/)[1]
    .replace(/&#10;/g, '\n')
    .replace(/&#13;/g, '\r')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
  assert.equal(decoded, documentHtml)
})

test('models guided tour state, first-run logic and step movement', () => {
  const tours = modules.tours
  assert.ok(tours.TOUR_STEPS.length >= 5)
  assert.ok(tours.TOUR_STEPS.every((step) => step.title && step.body && step.target))
  assert.equal(tours.shouldAutoStartTour(null, false), true)
  assert.equal(tours.shouldAutoStartTour(null, true), false)
  assert.equal(tours.shouldAutoStartTour(JSON.stringify({ completed: true }), false), false)
  assert.equal(tours.shouldAutoStartTour(JSON.stringify({ dismissed: true }), false), false)
  assert.equal(tours.shouldAutoStartTour('not-json', false), true)
  assert.equal(tours.readTourState('not-json').completed, false)
  assert.equal(tours.moveTourStep(0, 1, 6), 1)
  assert.equal(tours.moveTourStep(0, -1, 6), 0)
  assert.equal(tours.moveTourStep(5, 1, 6), 5)
  assert.equal(tours.moveTourStep(2, 0, 0), 0)
  const state = tours.createTourState(true)
  assert.equal(state.completed, true)
  assert.equal(state.dismissed, false)
  assert.equal(tours.createTourState(false).dismissed, true)
})

test('resolves accessibility preferences and offline guarantees', () => {
  const { accessibilityDataset, effectiveReduceMotion } = modules.accessibility
  assert.equal(effectiveReduceMotion(false, false), false)
  assert.equal(effectiveReduceMotion(false, true), true)
  assert.equal(effectiveReduceMotion(true, false), true)
  assert.deepEqual(accessibilityDataset({ highContrast: false, reduceMotion: false }, true), {
    highContrast: 'false',
    reduceMotion: 'true'
  })
  assert.deepEqual(accessibilityDataset({ highContrast: true, reduceMotion: false }, false), {
    highContrast: 'true',
    reduceMotion: 'false'
  })

  const offline = modules.offline
  assert.equal(offline.offlineStatusLabel(true), 'Online')
  assert.equal(offline.offlineStatusLabel(false), 'Offline')
  assert.ok(offline.OFFLINE_CAPABILITIES.some((entry) => /Node\.js/.test(entry)))
  assert.ok(offline.OFFLINE_CAPABILITIES.some((entry) => /Backup/i.test(entry)))
  assert.ok(offline.NETWORK_DEPENDENCIES.some((entry) => /npm/i.test(entry)))
  assert.ok(offline.NETWORK_DEPENDENCIES.some((entry) => /AI/i.test(entry)))
  assert.match(offline.offlineTooltip(false), /Offline/)
})
