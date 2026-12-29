import type { CompilePayload, Language, Runtime } from '../shared/types'
import { compileSnippet } from './compiler'

interface CompilerRequest {
  source: string
  language: Language
  cwd: string
  runtime: Runtime
  nodePaths?: string[]
}

async function readRequest(): Promise<CompilerRequest> {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as CompilerRequest
}

function write(payload: CompilePayload): void {
  process.stdout.write(JSON.stringify(payload))
}

async function main(): Promise<void> {
  const request = await readRequest()
  if (!request || typeof request.source !== 'string') {
    throw new Error('The compile request is malformed.')
  }

  const result = await compileSnippet(request.source, request.language, request.cwd, {
    nodePaths: request.nodePaths,
    runtime: request.runtime
  })

  if (result.ok) {
    write({ ok: true, code: result.code, native: result.native })
    return
  }

  write({ ok: false, error: result.error })
}

main().catch((error) => {
  write({
    ok: false,
    error: {
      title: 'Compile error',
      text: error instanceof Error ? (error.stack ?? error.message) : String(error)
    }
  })
})
