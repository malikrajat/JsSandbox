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
  { ok: true; code: string; native?: boolean } | { ok: false; error: CompileFailure }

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

const LAB_CALL_NAMES = new Set(['test', 'it', 'bench'])

function addBindingName(names: Set<string>, name: ts.BindingName): void {
  if (ts.isIdentifier(name)) {
    names.add(name.text)
    return
  }
  for (const element of name.elements) {
    if (ts.isOmittedExpression(element)) continue
    addBindingName(names, element.name)
  }
}

function isBlockScopedVariableList(list: ts.VariableDeclarationList): boolean {
  return (list.flags & ts.NodeFlags.BlockScoped) !== 0
}

function collectStatementScopedNames(
  statements: readonly ts.Statement[],
  names: Set<string>
): void {
  for (const statement of statements) {
    if (ts.isVariableStatement(statement)) {
      if (isBlockScopedVariableList(statement.declarationList)) {
        for (const declaration of statement.declarationList.declarations) {
          addBindingName(names, declaration.name)
        }
      }
    } else if (
      ts.isFunctionDeclaration(statement) ||
      ts.isClassDeclaration(statement) ||
      ts.isEnumDeclaration(statement) ||
      ts.isImportEqualsDeclaration(statement)
    ) {
      if (statement.name) names.add(statement.name.text)
    } else if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause
      if (!clause || clause.isTypeOnly) continue
      if (clause.name) names.add(clause.name.text)
      const bindings = clause.namedBindings
      if (!bindings) continue
      if (ts.isNamespaceImport(bindings)) {
        names.add(bindings.name.text)
      } else {
        for (const element of bindings.elements) {
          if (!element.isTypeOnly) names.add(element.name.text)
        }
      }
    }
  }
}

/** Collects `var` declarations hoisted to the nearest function/module scope. */
function collectVarNames(root: ts.Node, names: Set<string>): void {
  const visit = (child: ts.Node) => {
    if (
      child !== root &&
      (ts.isFunctionLike(child) ||
        ts.isClassLike(child) ||
        ts.isClassStaticBlockDeclaration(child) ||
        ts.isModuleDeclaration(child))
    ) {
      return
    }
    if (ts.isVariableDeclarationList(child) && !isBlockScopedVariableList(child)) {
      for (const declaration of child.declarations) {
        addBindingName(names, declaration.name)
      }
    }
    ts.forEachChild(child, visit)
  }
  ts.forEachChild(root, visit)
}

function collectFileScopeBindings(file: ts.SourceFile): Set<string> {
  const names = new Set<string>()
  collectStatementScopedNames(file.statements, names)
  collectVarNames(file, names)
  return names
}

function isFunctionScopeNode(node: ts.Node): node is ts.FunctionLikeDeclaration {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isConstructorDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node)
  )
}

/**
 * Rewrites top-level `test()`, `it()` and `bench()` calls so they carry their
 * source line numbers. User-defined bindings with those names (function,
 * variable, parameter, import, catch, destructuring, etc.) shadow the lab
 * harness and must not be rewritten.
 */
function rewriteLabCalls(
  node: ts.Node,
  file: ts.SourceFile,
  source: string,
  start: number,
  end: number,
  initialScopes: readonly ReadonlySet<string>[]
): string {
  const edits: Array<{ start: number; end: number; text: string }> = []
  const scopes: Array<ReadonlySet<string>> = [...initialScopes]
  const isShadowed = (name: string) => scopes.some((scope) => scope.has(name))

  const visit = (child: ts.Node) => {
    if (isFunctionScopeNode(child)) {
      const bindings = new Set<string>()
      for (const parameter of child.parameters) addBindingName(bindings, parameter.name)
      if ((ts.isFunctionDeclaration(child) || ts.isFunctionExpression(child)) && child.name) {
        bindings.add(child.name.text)
      }
      if (child.body) collectVarNames(child.body, bindings)
      scopes.push(bindings)
      ts.forEachChild(child, visit)
      scopes.pop()
      return
    }

    if (ts.isClassLike(child)) {
      const bindings = new Set<string>()
      if (child.name) bindings.add(child.name.text)
      scopes.push(bindings)
      ts.forEachChild(child, visit)
      scopes.pop()
      return
    }

    if (ts.isBlock(child) || ts.isModuleBlock(child)) {
      const bindings = new Set<string>()
      collectStatementScopedNames(child.statements, bindings)
      scopes.push(bindings)
      ts.forEachChild(child, visit)
      scopes.pop()
      return
    }

    if (ts.isSwitchStatement(child)) {
      const bindings = new Set<string>()
      for (const clause of child.caseBlock.clauses) {
        collectStatementScopedNames(clause.statements, bindings)
      }
      scopes.push(bindings)
      ts.forEachChild(child, visit)
      scopes.pop()
      return
    }

    if (ts.isCatchClause(child)) {
      const bindings = new Set<string>()
      if (child.variableDeclaration) addBindingName(bindings, child.variableDeclaration.name)
      scopes.push(bindings)
      ts.forEachChild(child, visit)
      scopes.pop()
      return
    }

    if (ts.isForStatement(child) || ts.isForInStatement(child) || ts.isForOfStatement(child)) {
      const bindings = new Set<string>()
      const initializer = child.initializer
      if (
        initializer &&
        ts.isVariableDeclarationList(initializer) &&
        isBlockScopedVariableList(initializer)
      ) {
        for (const declaration of initializer.declarations) {
          addBindingName(bindings, declaration.name)
        }
      }
      scopes.push(bindings)
      ts.forEachChild(child, visit)
      scopes.pop()
      return
    }

    if (ts.isCallExpression(child) && ts.isIdentifier(child.expression)) {
      const name = child.expression.text
      if (LAB_CALL_NAMES.has(name) && !isShadowed(name)) {
        const calleeStart = child.expression.getStart(file)
        const calleeEnd = child.expression.getEnd()
        if (calleeStart >= start && calleeEnd <= end) {
          const line = file.getLineAndCharacterOfPosition(calleeStart).line + 1
          const wrapper = name === 'bench' ? '__JSSANDBOX_BENCH__' : '__JSSANDBOX_TEST__'
          edits.push({
            start: calleeStart - start,
            end: calleeEnd - start,
            text: `(globalThis.${wrapper}?.(${line}, ${name}) ?? ${name})`
          })
        }
      }
    }
    ts.forEachChild(child, visit)
  }
  visit(node)
  if (edits.length === 0) return source.slice(start, end)
  let text = source.slice(start, end)
  edits
    .sort((left, right) => right.start - left.start)
    .forEach((edit) => {
      text = text.slice(0, edit.start) + edit.text + text.slice(edit.end)
    })
  return text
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

interface MagicComment {
  start: number
  end: number
  line: number
  expression: string
  standalone: boolean
}

interface StatementInfo {
  node: ts.Statement
  parent: ts.Node | undefined
  start: number
  end: number
  startLine: number
  endLine: number
}

interface Replacement {
  start: number
  end: number
  text: string
}

function collectMagicComments(source: string, file: ts.SourceFile): MagicComment[] {
  if (!source.includes('//?')) return []
  const comments: MagicComment[] = []
  const seen = new Set<number>()

  const inspect = (ranges: readonly ts.CommentRange[] | undefined) => {
    if (!ranges) return
    for (const range of ranges) {
      if (range.kind !== ts.SyntaxKind.SingleLineCommentTrivia) continue
      if (seen.has(range.pos)) continue
      const text = source.slice(range.pos, range.end)
      if (!text.startsWith('//?')) continue
      seen.add(range.pos)
      const line = file.getLineAndCharacterOfPosition(range.pos).line + 1
      const lineStart = source.lastIndexOf('\n', range.pos - 1) + 1
      comments.push({
        start: range.pos,
        end: range.end,
        line,
        expression: text.slice(3).trim(),
        standalone: source.slice(lineStart, range.pos).trim() === ''
      })
    }
  }

  const visit = (node: ts.Node) => {
    inspect(ts.getLeadingCommentRanges(source, node.getFullStart()))
    inspect(ts.getTrailingCommentRanges(source, node.getEnd()))
    if (node.kind >= ts.SyntaxKind.FirstNode) {
      for (const child of node.getChildren(file)) visit(child)
    }
  }

  visit(file)
  return comments.sort((left, right) => left.start - right.start)
}

function magicLogCode(line: number, expression: string): string {
  return `try{globalThis.__JSSANDBOX_MAGIC__?.(${line}, (${expression}))}catch(__jssandboxError){globalThis.__JSSANDBOX_REPORT_ERROR__?.(${line}, __jssandboxError)};`
}

function defaultMagicExpression(
  statement: StatementInfo,
  source: string,
  file: ts.SourceFile
): string | null {
  const node = statement.node
  if (ts.isVariableStatement(node)) {
    const declarations = node.declarationList.declarations
    if (declarations.length === 1 && ts.isIdentifier(declarations[0].name)) {
      return declarations[0].name.text
    }
    return null
  }
  if (ts.isExpressionStatement(node)) {
    return source.slice(node.expression.getStart(file), node.expression.getEnd())
  }
  return null
}

function isSingleStatementBody(parent: ts.Node, node: ts.Node): boolean {
  switch (parent.kind) {
    case ts.SyntaxKind.IfStatement:
      return (
        (parent as ts.IfStatement).thenStatement === node ||
        (parent as ts.IfStatement).elseStatement === node
      )
    case ts.SyntaxKind.WhileStatement:
      return (parent as ts.WhileStatement).statement === node
    case ts.SyntaxKind.DoStatement:
      return (parent as ts.DoStatement).statement === node
    case ts.SyntaxKind.ForStatement:
      return (parent as ts.ForStatement).statement === node
    case ts.SyntaxKind.ForInStatement:
      return (parent as ts.ForInStatement).statement === node
    case ts.SyntaxKind.ForOfStatement:
      return (parent as ts.ForOfStatement).statement === node
    case ts.SyntaxKind.WithStatement:
      return (parent as ts.WithStatement).statement === node
    case ts.SyntaxKind.LabeledStatement:
      return (parent as ts.LabeledStatement).statement === node
    default:
      return false
  }
}

function buildMagicReplacements(
  source: string,
  file: ts.SourceFile,
  comments: MagicComment[]
): Replacement[] {
  const replacements: Replacement[] = []
  const statements: StatementInfo[] = []
  const nodes: Array<{ node: ts.Node; start: number; end: number }> = []

  const visit = (node: ts.Node, parent: ts.Node | undefined) => {
    if (node.kind !== ts.SyntaxKind.SourceFile) {
      const start = node.getStart(file)
      const end = node.getEnd()
      nodes.push({ node, start, end })
      if (
        ts.isStatement(node) &&
        node.kind !== ts.SyntaxKind.Block &&
        node.kind !== ts.SyntaxKind.ModuleBlock
      ) {
        const startLine = file.getLineAndCharacterOfPosition(start).line + 1
        const endLine = file.getLineAndCharacterOfPosition(end).line + 1
        statements.push({ node, parent, start, end, startLine, endLine })
      }
    }
    ts.forEachChild(node, (child) => visit(child, node))
  }
  visit(file, undefined)

  const safeContainers = new Set<ts.SyntaxKind>([
    ts.SyntaxKind.SourceFile,
    ts.SyntaxKind.Block,
    ts.SyntaxKind.ModuleBlock,
    ts.SyntaxKind.CaseClause,
    ts.SyntaxKind.DefaultClause
  ])
  const grouped = new Map<StatementInfo, string[]>()

  for (const comment of comments) {
    if (comment.standalone) {
      const smallest = nodes
        .filter((entry) => entry.start <= comment.start && comment.start <= entry.end)
        .sort((left, right) => left.end - left.start - (right.end - right.start))[0]
      if (!smallest || safeContainers.has(smallest.node.kind)) {
        if (comment.expression) {
          replacements.push({
            start: comment.start,
            end: comment.start,
            text: `;${magicLogCode(comment.line, comment.expression)}`
          })
        }
        continue
      }
    }

    const candidates = statements
      .filter((entry) => entry.startLine <= comment.line && comment.line <= entry.endLine)
      .sort(
        (left, right) =>
          left.end - left.start - (right.end - right.start) || right.start - left.start
      )
    const target = candidates[0]
    if (!target) continue

    const expression = comment.expression || defaultMagicExpression(target, source, file)
    if (!expression) continue

    const logs = grouped.get(target) ?? []
    logs.push(magicLogCode(comment.line, expression))
    grouped.set(target, logs)
  }

  for (const [target, logs] of grouped) {
    const logText = logs.join('')
    if (target.parent && isSingleStatementBody(target.parent, target.node)) {
      replacements.push({
        start: target.start,
        end: target.end,
        text: `{${source.slice(target.start, target.end)};${logText}}`
      })
    } else {
      replacements.push({
        start: target.end,
        end: target.end,
        text: `;${logText}`
      })
    }
  }

  return replacements
}

/**
 * Wraps top-level expression statements so the runner can display each value as
 * soon as it executes. This is what makes it possible to see earlier results
 * when a later line throws. It also turns `//? expression` magic comments into
 * log calls at the end of the line that contains them.
 *
 * Every edit is made in place, on the existing lines, so line numbers in stack
 * traces stay accurate. Console calls are left alone because they already
 * produce their own output.
 */
export function instrumentSnippet(source: string, language: Language): string {
  if (!source.trim()) return source

  const fileName = `snippet.${EXTENSIONS[language]}`
  const kind = scriptKind(language)
  const original = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind)
  const magicComments = collectMagicComments(source, original)

  let cleaned = source
  if (magicComments.length > 0) {
    for (const comment of [...magicComments].sort((left, right) => right.start - left.start)) {
      cleaned =
        cleaned.slice(0, comment.start) +
        ' '.repeat(comment.end - comment.start) +
        cleaned.slice(comment.end)
    }
  }

  const file =
    magicComments.length > 0
      ? ts.createSourceFile(fileName, cleaned, ts.ScriptTarget.Latest, true, kind)
      : original
  const fileBindings = collectFileScopeBindings(file)
  const replacements: Replacement[] = []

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
    const expressionText = rewriteLabCalls(expression, file, cleaned, start, end, [fileBindings])
    if (isConsoleCall(expression)) {
      replacements.push({
        start,
        end,
        text: `var __jssandboxStart=performance.now();try{(${expressionText});globalThis.__JSSANDBOX_TIMELINE__?.(${line}, performance.now()-__jssandboxStart, 'ok', '')}catch(__jssandboxError){globalThis.__JSSANDBOX_TIMELINE__?.(${line}, performance.now()-__jssandboxStart, 'error', String(__jssandboxError?.message ?? __jssandboxError));globalThis.__JSSANDBOX_REPORT_ERROR__?.(${line}, __jssandboxError)};`
      })
      continue
    }
    replacements.push({
      start,
      end,
      text: `var __jssandboxStart=performance.now();try{const __jssandboxValue=(${expressionText});globalThis.__JSSANDBOX_RESULT__?.(${line}, __jssandboxValue);globalThis.__JSSANDBOX_TIMELINE__?.(${line}, performance.now()-__jssandboxStart, 'ok', '')}catch(__jssandboxError){globalThis.__JSSANDBOX_TIMELINE__?.(${line}, performance.now()-__jssandboxStart, 'error', String(__jssandboxError?.message ?? __jssandboxError));globalThis.__JSSANDBOX_REPORT_ERROR__?.(${line}, __jssandboxError)};`
    })
  }

  // Keep the friendly behaviour of showing a final single-variable initializer,
  // even though it is a declaration rather than an expression statement. The
  // result callback returns its value so the initializer is not overwritten
  // with undefined.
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
          text: `globalThis.__JSSANDBOX_RESULT__?.(${line}, (${cleaned.slice(start, end)}))`
        })
      }
    }
  }

  if (magicComments.length > 0) {
    replacements.push(...buildMagicReplacements(cleaned, file, magicComments))
  }

  if (replacements.length === 0) return source

  let transformed = cleaned
  replacements
    .sort((left, right) => right.start - left.start || right.end - left.end)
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
  if (/react\/jsx-runtime|Could not resolve "react"|Could not resolve "react-dom"/i.test(text)) {
    text +=
      '\n\nHint: JsSandbox bundles React for JSX, but this compile could not resolve react or react-dom. If the workspace overrides React, run "npm install react react-dom" in the working directory; otherwise check that the bundled engine resources are present (run "npm run build:engine").'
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
  const primary = await buildCode(instrumented, language, cwd, nodePaths, runtime, true)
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
      const lenient = await buildCode(instrumented, language, cwd, nodePaths, runtime, false)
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
