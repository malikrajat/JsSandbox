import type { Message } from 'esbuild'
import * as ts from 'typescript'
import type { Language, RunLocation, Runtime } from '../shared/types'

type EsbuildApi = typeof import('esbuild')

let esbuildModule: Promise<EsbuildApi> | null = null

function loadEsbuild(): Promise<EsbuildApi> {
  // Loaded lazily so ESBUILD_BINARY_PATH can be set for packaged builds before
  // the esbuild module captures it.
  esbuildModule ??= import('esbuild')
  return esbuildModule
}

export interface CompileOptions {
  /**
   * Extra directories used to resolve packages when the working directory does
   * not contain them. The packaged app uses this for the bundled JSX runtime.
   */
  nodePaths?: string[]
  runtime?: Runtime
}

export interface CompileFailure {
  title: string
  text: string
  location?: RunLocation
}

export type CompileResult =
  | { ok: true; code: string; native?: boolean }
  | { ok: false; error: CompileFailure }

const LOADERS: Record<Language, 'js' | 'ts' | 'jsx' | 'tsx'> = {
  javascript: 'js',
  typescript: 'ts',
  jsx: 'jsx',
  tsx: 'tsx'
}

const EXTENSIONS: Record<Language, string> = {
  javascript: 'js',
  typescript: 'ts',
  jsx: 'jsx',
  tsx: 'tsx'
}

function scriptKind(language: Language): ts.ScriptKind {
  switch (language) {
    case 'typescript':
      return ts.ScriptKind.TS
    case 'jsx':
      return ts.ScriptKind.JSX
    case 'tsx':
      return ts.ScriptKind.TSX
    default:
      return ts.ScriptKind.JS
  }
}

function isConsoleCall(expression: ts.Expression): boolean {
  if (!ts.isCallExpression(expression)) return false
  const callee = expression.expression
  if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)) {
    return callee.expression.text === 'console'
  }
  if (ts.isElementAccessExpression(callee) && ts.isIdentifier(callee.expression)) {
    return callee.expression.text === 'console'
  }
  return false
}

/**
 * Wraps top-level expression statements so the runner can display each value as
 * soon as it executes. This is what makes it possible to see earlier results
 * when a later line throws.
 *
 * Every edit is made in place, on the existing lines, so line numbers in stack
 * traces stay accurate. Console calls are left alone because they already
 * produce their own output.
 */
export function instrumentSnippet(source: string, language: Language): string {
  if (!source.trim()) return source

  const fileName = `snippet.${EXTENSIONS[language]}`
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(language)
  )
  const replacements: Array<{ start: number; end: number; text: string }> = []

  let inDirectivePrologue = true
  for (const statement of file.statements) {
    if (
      inDirectivePrologue &&
      ts.isExpressionStatement(statement) &&
      ts.isStringLiteral(statement.expression)
    ) {
      continue
    }
    inDirectivePrologue = false

    if (!ts.isExpressionStatement(statement)) {
      continue
    }

    const expression = statement.expression
    const start = expression.getStart(file)
    const end = expression.getEnd()
    const line = file.getLineAndCharacterOfPosition(start).line + 1
    const expressionText = source.slice(start, end)
    if (isConsoleCall(expression)) {
      replacements.push({
        start,
        end,
        text: `try{(${expressionText})}catch(__jssandboxError){globalThis.__JSSANDBOX_REPORT_ERROR__?.(${line}, __jssandboxError)};`
      })
      continue
    }
    replacements.push({
      start,
      end,
      text: `try{globalThis.__JSSANDBOX_RESULT__?.(${line}, (${expressionText}))}catch(__jssandboxError){globalThis.__JSSANDBOX_REPORT_ERROR__?.(${line}, __jssandboxError)};`
    })
  }

  // Keep the friendly behaviour of showing a final single-variable initializer,
  // even though it is a declaration rather than an expression statement.
  const last = file.statements[file.statements.length - 1]
  if (last && ts.isVariableStatement(last)) {
    const declarations = last.declarationList.declarations
    if (declarations.length === 1) {
      const declaration = declarations[0]
      if (declaration.initializer && ts.isIdentifier(declaration.name)) {
        const start = declaration.initializer.getStart(file)
        const end = declaration.initializer.getEnd()
        const line = file.getLineAndCharacterOfPosition(start).line + 1
        replacements.push({
          start,
          end,
          text: `globalThis.__JSSANDBOX_RESULT__?.(${line}, (${source.slice(start, end)}))`
        })
      }
    }
  }

  if (replacements.length === 0) return source

  let transformed = source
  replacements
    .sort((left, right) => right.start - left.start)
    .forEach((replacement) => {
      transformed =
        transformed.slice(0, replacement.start) +
        replacement.text +
        transformed.slice(replacement.end)
    })
  return transformed
}

function hasStaticImports(source: string, language: Language): boolean {
  const file = ts.createSourceFile(
    `snippet.${EXTENSIONS[language]}`,
    source,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(language)
  )
  return file.statements.some(
    (statement) =>
      ts.isImportDeclaration(statement) ||
      (ts.isExportDeclaration(statement) && !!statement.moduleSpecifier)
  )
}

function isRuntimeOnlyCompileFailure(errors: Message[]): boolean {
  if (errors.length === 0) return false
  return errors.every((error) =>
    /Cannot assign to .+ because it is (?:a constant|an import)/i.test(error.text)
  )
}


interface BuildSuccess {
  ok: true
  code: string
}

interface BuildFailureResult {
  ok: false
  errors: Message[]
  message?: string
}

async function buildCode(
  contents: string,
  language: Language,
  cwd: string,
  nodePaths: string[] | undefined,
  runtime: Runtime,
  bundle: boolean
): Promise<BuildSuccess | BuildFailureResult> {
  const browser = runtime === 'browser'
  const hybrid = runtime === 'hybrid'
  try {
    const { build } = await loadEsbuild()
    const result = await build({
      stdin: {
        contents,
        sourcefile: `snippet.${EXTENSIONS[language]}`,
        resolveDir: cwd,
        loader: LOADERS[language]
      },
      absWorkingDir: cwd,
      nodePaths,
      bundle,
      write: false,
      format: 'esm',
      platform: browser ? 'browser' : 'node',
      target: browser ? 'es2022' : 'node22',
      mainFields: hybrid ? ['browser', 'module', 'main'] : undefined,
      define: browser
        ? { 'process.env.NODE_ENV': '"production"' }
        : hybrid
          ? { 'process.env.NODE_ENV': '"production"' }
          : undefined,
      jsx: 'automatic',
      sourcemap: 'inline',
      sourcesContent: true,
      keepNames: true,
      charset: 'utf8',
      legalComments: 'none',
      logLevel: 'silent',
      color: false
    })

    const output = result.outputFiles?.[0]
    if (!output) {
      return { ok: false, errors: [], message: 'The compiler did not produce any output.' }
    }

    return { ok: true, code: output.text }
  } catch (error) {
    const failure = error as { errors?: Message[]; message?: string }
    return {
      ok: false,
      errors: failure.errors ?? [],
      message: failure.message ?? String(error)
    }
  }
}

function formatMessage(message: Message): string {
  const location = message.location
  let output = message.text

  if (location) {
    output += `\n  at ${location.file}:${location.line}:${location.column + 1}`
    if (location.lineText) {
      output += `\n\n  ${location.lineText.replace(/\t/g, '  ')}\n  ${' '.repeat(
        Math.max(0, location.column)
      )}^`
    }
  }

  if (message.notes?.length) {
    output += `\n${message.notes.map((note) => `  note: ${note.text}`).join('\n')}`
  }

  return output
}

function markerFor(message: Message): RunLocation | undefined {
  if (!message.location) return undefined
  return {
    line: message.location.line,
    column: message.location.column + 1,
    length: Math.max(1, message.location.length)
  }
}

function failureResult(failure: BuildFailureResult, runtime: Runtime): CompileResult {
  if (!failure.errors.length) {
    return {
      ok: false,
      error: {
        title: 'Compile error',
        text: failure.message ?? 'The compiler could not build this snippet.'
      }
    }
  }

  const messages = failure.errors.slice(0, 5)
  let text = messages.map(formatMessage).join('\n\n')
  if (
    /react\/jsx-runtime|Could not resolve "react"|Could not resolve "react-dom"/i.test(text)
  ) {
    text +=
      '\n\nHint: JSX needs React installed in the working directory. Run "npm install react react-dom" there, or switch to JavaScript/TypeScript.'
  }
  if (
    runtime === 'browser' &&
    /Could not resolve "node:|Could not resolve "fs"|Could not resolve "path"|Could not resolve "crypto"/i.test(
      text
    )
  ) {
    text +=
      '\n\nHint: Node.js built-in modules are not available in the Browser runtime. Switch to Node.js to use them.'
  }

  return {
    ok: false,
    error: {
      title: 'Compile error',
      text,
      location: markerFor(messages[0])
    }
  }
}

export async function compileSnippet(
  source: string,
  language: Language,
  cwd: string,
  options: CompileOptions = {}
): Promise<CompileResult> {
  const runtime: Runtime = options.runtime ?? 'node'
  const instrumented = instrumentSnippet(source, language)
  const nodePaths = options.nodePaths?.filter(Boolean)
  const primary = await buildCode(
    instrumented,
    language,
    cwd,
    nodePaths,
    runtime,
    true
  )
  if (primary.ok) return { ok: true, code: primary.code }

  // An instrumentation rewrite should never cause the source to stop compiling.
  // If it does, build the untouched source and report errors against that.
  if (instrumented !== source) {
    const untouched = await buildCode(source, language, cwd, nodePaths, runtime, true)
    if (untouched.ok) return { ok: true, code: untouched.code }

    // Some checks (notably assignment to a const) are reported by esbuild before
    // JavaScript would throw at runtime. Build without bundling so earlier lines
    // can still execute and the runtime can report the error on its own line.
    const canRunLenient =
      isRuntimeOnlyCompileFailure(untouched.errors) &&
      (runtime !== 'browser' || !hasStaticImports(source, language))
    if (canRunLenient) {
      const lenient = await buildCode(
        instrumented,
        language,
        cwd,
        nodePaths,
        runtime,
        false
      )
      if (lenient.ok) {
        return {
          ok: true,
          code: lenient.code,
          native: runtime !== 'browser'
        }
      }
    }

    return failureResult(untouched, runtime)
  }

  return failureResult(primary, runtime)
}
