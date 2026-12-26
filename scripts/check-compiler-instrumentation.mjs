import { strict as assert } from 'node:assert'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const root = process.cwd()
const cacheDir = join(root, 'node_modules', '.cache')
const outfile = join(cacheDir, 'jssandbox-compiler-test.mjs')
await mkdir(cacheDir, { recursive: true })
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

const { compileSnippet } = await import(`${pathToFileURL(outfile).href}?v=${Date.now()}`)

async function compileOk(source, language = 'javascript') {
  const result = await compileSnippet(source, language, root, { runtime: 'node' })
  if (!result.ok) {
    throw new Error(`Expected compile success, got: ${result.error?.text ?? 'unknown error'}`)
  }
  return result.code
}

async function runCompiled(code) {
  const results = []
  const magic = []
  const timeline = []
  const errors = []
  globalThis.__JSSANDBOX_RESULT__ = (line, value) => {
    results.push([line, value])
    return value
  }
  globalThis.__JSSANDBOX_MAGIC__ = (line, value) => {
    magic.push([line, value])
    return value
  }
  globalThis.__JSSANDBOX_TIMELINE__ = (line, durationMs, status, text) => {
    timeline.push([line, durationMs, status, text])
  }
  globalThis.__JSSANDBOX_REPORT_ERROR__ = (line, error) => {
    errors.push([line, error])
  }
  try {
    await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
  } finally {
    delete globalThis.__JSSANDBOX_RESULT__
    delete globalThis.__JSSANDBOX_MAGIC__
    delete globalThis.__JSSANDBOX_TIMELINE__
    delete globalThis.__JSSANDBOX_REPORT_ERROR__
  }
  return { results, magic, timeline, errors }
}

// 1. The final single-variable initializer must keep its value.
{
  const code = await compileOk(
    [
      'globalThis.__captured = []',
      'setTimeout(() => globalThis.__captured.push(x), 10)',
      'const x = 5'
    ].join('\n')
  )
  globalThis.__captured = []
  const { results, errors } = await runCompiled(code)
  await new Promise((resolve) => setTimeout(resolve, 40))
  assert.deepEqual(errors, [])
  assert.deepEqual(globalThis.__captured, [5], 'final initializer value was lost')
  assert.ok(
    results.some(([, value]) => value === 5),
    'final initializer result should still be reported'
  )
  delete globalThis.__captured
}

// 2. Explicit magic comment expression logs after the line executes.
{
  const code = await compileOk(
    ['const a = 2', 'const b = a + 3 //? b * 10', 'b'].join('\n')
  )
  const { magic, results, errors } = await runCompiled(code)
  assert.deepEqual(errors, [])
  assert.deepEqual(magic, [[2, 50]])
  assert.ok(results.some(([line, value]) => line === 3 && value === 5))
}

// 3. Empty //? logs the declared variable or expression on that line.
{
  const variableCode = await compileOk(
    ['const a = 4', 'const b = a + 1 //?', 'b'].join('\n')
  )
  const variableRun = await runCompiled(variableCode)
  assert.deepEqual(variableRun.magic, [[2, 5]])

  const expressionCode = await compileOk(['const a = 2', 'a + 8 //?'].join('\n'))
  const expressionRun = await runCompiled(expressionCode)
  assert.deepEqual(expressionRun.magic, [[2, 10]])
}

// 4. A magic comment attached to a single-statement if body only runs with it.
{
  const code = await compileOk(
    [
      'globalThis.__hit = 0',
      'let flag = false',
      'if (flag) globalThis.__hit = 1 //? flag',
      'flag = true',
      'if (flag) globalThis.__hit = globalThis.__hit + 1 //? flag',
      'globalThis.__hit'
    ].join('\n')
  )
  const { magic, errors } = await runCompiled(code)
  assert.deepEqual(errors, [])
  assert.deepEqual(magic, [[5, true]])
  assert.equal(globalThis.__hit, 1)
  delete globalThis.__hit
}

// 5. Magic comment lookalikes inside strings are ignored.
{
  const code = await compileOk(["const s = '//? not magic'", 's'].join('\n'))
  const { magic, errors } = await runCompiled(code)
  assert.deepEqual(errors, [])
  assert.deepEqual(magic, [])
}

// 6. Standalone magic comment lines work.
{
  const code = await compileOk(['const x = 7', '//? x * 2', 'x'].join('\n'))
  const { magic, errors } = await runCompiled(code)
  assert.deepEqual(errors, [])
  assert.deepEqual(magic, [[2, 14]])
}

// 7. Errors thrown by a magic expression are reported on the comment line.
{
  const code = await compileOk(['const x = 1', 'x //? missingName'].join('\n'))
  const { magic, errors } = await runCompiled(code)
  assert.deepEqual(magic, [])
  assert.equal(errors.length, 1)
  assert.equal(errors[0][0], 2)
}

// 8. A magic comment on the same line as the final variable initializer.
{
  const code = await compileOk(['const x = 5 //? x'].join('\n'))
  const { magic, results, errors } = await runCompiled(code)
  assert.deepEqual(errors, [])
  assert.deepEqual(magic, [[1, 5]])
  assert.ok(results.some(([line, value]) => line === 1 && value === 5))
}

// 9. Missing React dependency fails with the bundled-runtime hint.
{
  const { mkdtemp, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = await mkdtemp(join(tmpdir(), 'jssandbox-compiler-'))
  try {
    const result = await compileSnippet('export default <div />', 'jsx', dir, {
      runtime: 'node'
    })
    assert.equal(result.ok, false)
    assert.match(result.error?.text ?? '', /bundles React for JSX/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

// 10. Top-level expressions emit timeline rows with status and error text.
{
  const code = await compileOk(['const a = 1', 'a + 1', 'missingName'].join('\n'))
  const { timeline, errors } = await runCompiled(code)
  assert.ok(
    timeline.some(([line, , status]) => line === 2 && status === 'ok'),
    'successful expression should have an ok timeline row'
  )
  assert.ok(
    timeline.some(
      ([line, , status, text]) =>
        line === 3 && status === 'error' && /missingName/.test(String(text))
    ),
    'failing expression should have an error timeline row'
  )
  assert.equal(errors.length, 1)
}

await rm(outfile, { force: true })
console.log('compiler instrumentation checks passed')
