import { _electron as electron } from 'playwright-core'

const code = `import { hello as h2 } from 'demo2'
import { hello as h3 } from 'demo3'
h2(1)
h3(2)
'end'`

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })
await page.selectOption('.language-select', 'typescript')
await page.waitForTimeout(500)

await page.evaluate(() => {
  const api = window.__jssandboxMonaco
  const ts = api.typescript.typescriptDefaults
  const options = ts.getCompilerOptions()
  ts.setCompilerOptions({
    ...options,
    baseUrl: 'file:///jssandbox',
    paths: { '*': ['node_modules/*'] }
  })
  ts.setDiagnosticsOptions({
    noSemanticValidation: false,
    noSyntaxValidation: false,
    diagnosticCodesToIgnore: []
  })
  ts.addExtraLib(
    'export declare function hello(name: string): string',
    'file:///jssandbox/node_modules/demo2/index.d.ts'
  )
  ts.addExtraLib(
    JSON.stringify({ name: 'demo3', version: '1.0.0', types: 'dist/index.d.ts' }),
    'file:///jssandbox/node_modules/demo3/package.json'
  )
  ts.addExtraLib(
    'export declare function hello(name: string): string',
    'file:///jssandbox/node_modules/demo3/dist/index.d.ts'
  )
})

await page.evaluate((value) => {
  window.__jssandboxMonaco.editor.getEditors()[0].getModel().setValue(value)
}, code)
await page.waitForTimeout(3_000)

const result = await page.evaluate(async () => {
  const api = window.__jssandboxMonaco
  const editor = api.editor.getEditors()[0]
  const model = editor.getModel()
  const markers = api.editor.getModelMarkers({ owner: 'typescript' }).map((marker) => ({
    code: marker.code,
    message: marker.message,
    line: marker.startLineNumber
  }))

  const getWorker = await api.typescript.getTypeScriptWorker()
  const worker = await getWorker(model.uri)
  const uri = model.uri.toString()
  const completions = await worker.getCompletionsAtPosition(uri, 3 * 0 + 52)
  return {
    markers,
    completionNames: completions?.entries.slice(0, 15).map((entry) => entry.name) ?? [],
    uri
  }
})

console.log(JSON.stringify(result, null, 2))
await app.close()
