import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const root = process.cwd()
let outputDirectory
let compileSnippet

before(async () => {
  const cacheDirectory = join(root, 'node_modules', '.cache')
  await mkdir(cacheDirectory, { recursive: true })
  outputDirectory = await mkdtemp(join(cacheDirectory, 'jssandbox-compiler-tests-'))
  const outfile = join(outputDirectory, 'compiler.mjs')
  await build({
    entryPoints: [join(root, 'src', 'engine', 'compiler.ts')],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    external: ['esbuild', 'typescript'],
    logLevel: 'silent'
  })
  ;({ compileSnippet } = await import(pathToFileURL(outfile).href))
})

after(async () => {
  if (outputDirectory) {
    await rm(outputDirectory, { recursive: true, force: true })
  }
})

test('compiles JavaScript and TypeScript snippets', async () => {
  const javascript = await compileSnippet('const answer = 6 * 7\nanswer', 'javascript', root, {
    runtime: 'node'
  })
  assert.equal(javascript.ok, true)
  assert.match(javascript.code, /answer/)

  const typescript = await compileSnippet(
    'const answer: number = 21 * 2\nanswer',
    'typescript',
    root,
    { runtime: 'node' }
  )
  assert.equal(typescript.ok, true)
  assert.match(typescript.code, /answer/)
})

test('rewrites test() and bench() calls with their source line numbers', async () => {
  const source = [
    "test('adds numbers', () => {",
    '  expect(1 + 1).toBe(2)',
    '})',
    "bench('loop', () => {",
    '  return 1',
    '})',
    "describe('suite', () => {",
    "  it('works', () => expect(true).toBe(true))",
    '})'
  ].join('\n')
  const result = await compileSnippet(source, 'javascript', root, { runtime: 'node' })
  assert.equal(result.ok, true)
  assert.match(result.code, /__JSSANDBOX_TEST__\?\.\(1, test\)/)
  assert.match(result.code, /__JSSANDBOX_BENCH__\?\.\(4, bench\)/)
  assert.match(result.code, /__JSSANDBOX_TEST__\?\.\(8, it\)/)
})

test('does not rewrite lab calls shadowed by user bindings', async () => {
  const cases = [
    'function test(x) { return x * 2 }\nconsole.log(test(21))',
    'const it = (value) => value + 1\nconsole.log(it(1))',
    'const { bench } = { bench: (value) => value * 3 }\nconsole.log(bench(2))',
    'console.log(((test) => test(5))((value) => value))',
    'try { throw 1 } catch (test) { console.log(test) }'
  ]
  for (const source of cases) {
    const result = await compileSnippet(source, 'javascript', root, { runtime: 'node' })
    assert.equal(result.ok, true, source)
    assert.doesNotMatch(result.code, /__JSSANDBOX_(?:TEST|BENCH)__/, source)
  }
})

test('still rewrites lab calls when only inner scopes shadow the name', async () => {
  const source = [
    "describe('mixed', () => {",
    "  test('rewritten', () => { expect(true).toBe(true) })",
    '  ;(() => {',
    '    const test = (value) => value',
    '    test(1)',
    '  })()',
    '})'
  ].join('\n')
  const result = await compileSnippet(source, 'javascript', root, { runtime: 'node' })
  assert.equal(result.ok, true)
  assert.equal(result.code.match(/__JSSANDBOX_TEST__\?\./g)?.length, 1)
})

test('compiles JSX when React is resolvable', async () => {
  const result = await compileSnippet(
    'const element = <div>hello</div>\nelement.type',
    'jsx',
    root,
    { runtime: 'node' }
  )
  assert.equal(result.ok, true)
  assert.match(result.code, /hello/)
})

test('adds the bundled React hint when JSX cannot resolve React', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'jssandbox-no-react-'))
  try {
    const result = await compileSnippet('export default <div />', 'jsx', directory, {
      runtime: 'node'
    })
    assert.equal(result.ok, false)
    assert.match(result.error.text, /bundles React for JSX/)
    assert.match(result.error.text, /npm install react react-dom/)
    assert.match(result.error.text, /npm run build:engine/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('adds the browser runtime hint for Node built-ins', async () => {
  const result = await compileSnippet("import fs from 'node:fs'\nfs", 'javascript', root, {
    runtime: 'browser'
  })
  assert.equal(result.ok, false)
  assert.match(
    result.error.text,
    /Node\.js built-in modules are not available in the Browser runtime/
  )
})

test('uses the lenient unbundled path for runtime-only const assignment errors', async () => {
  const source = 'const value = 1\nvalue = 2\nvalue'
  const node = await compileSnippet(source, 'javascript', root, { runtime: 'node' })
  assert.equal(node.ok, true)
  assert.equal(node.native, true)
  assert.match(node.code, /__JSSANDBOX_RESULT__/)

  const browser = await compileSnippet(source, 'javascript', root, { runtime: 'browser' })
  assert.equal(browser.ok, true)
  assert.equal(browser.native, false)
})
