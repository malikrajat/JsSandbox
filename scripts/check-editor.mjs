import { _electron as electron } from 'playwright-core'

const app = await electron.launch({ args: ['.'], cwd: process.cwd(), timeout: 30_000 })
const page = await app.firstWindow()
await page.waitForSelector('.monaco-editor', { timeout: 20_000 })

await page.evaluate(() => {
  const api = window.__jssandboxMonaco
  const model = api.editor.getEditors()[0].getModel()
  model.setValue("const answer: number = 'not a number'\nanswer")
})

await page.selectOption('.language-select', 'typescript')
await page.waitForTimeout(2_500)

const result = await page.evaluate(async () => {
  const api = window.__jssandboxMonaco
  const model = api.editor.getEditors()[0].getModel()
  const getWorker = await api.typescript.getTypeScriptWorker()
  const worker = await getWorker(model.uri)
  const uri = model.uri.toString()
  const [semantic, syntactic, completions] = await Promise.all([
    worker.getSemanticDiagnostics(uri),
    worker.getSyntacticDiagnostics(uri),
    worker.getCompletionsAtPosition(uri, 0)
  ])

  return {
    semantic: semantic.map((item) => item.messageText),
    syntactic: syntactic.map((item) => item.messageText),
    suggestionCount: completions?.entries.length ?? 0,
    markers: api.editor.getModelMarkers({}).map((marker) => ({
      owner: marker.owner,
      severity: marker.severity,
      message: marker.message,
      line: marker.startLineNumber
    }))
  }
})

console.log(JSON.stringify(result, null, 2))
await page.screenshot({ path: 'screenshots/editor-diagnostics.png' })
await app.close()
